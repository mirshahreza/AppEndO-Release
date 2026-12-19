import { randomUUID } from 'node:crypto';
import { Op, type Sequelize } from 'sequelize';
import { getAiAgentRunModel } from '../../domain/ai/aiControlPlaneSequelizeModels';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { getRecordEventModel } from '../../domain/record-events/recordEventSequelizeModels';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { logger } from '../../../core/logging/Logger';
import { closeEndoApprovalRecord } from '../../../core/ai/tools/native/endoApprovalBroker';

/**
 * #31 Phase 1 — an EndO agent run is a DB record (`base_ai_agent_runs`: owner, trigger, status).
 * Its stream events are record events on that run (`subject_kind` base_ai_agent_runs,
 * `event_kind` agent.event), numbered by `subject_seq`, so a chat that lost its stream can
 * reattach and replay what it missed. Text deltas are not stored: the final `done` event carries
 * the whole answer. Stop writes `cancel_requested_at`; the process running the run sees it on its
 * next heartbeat and fires the run's abort signal.
 *
 * A run that stops for the user's approval is saved as `waiting_approval` with what it needs to go
 * on (`resume_state`, JSON written by the agent service); no process holds it while it waits. When
 * the user decides, the run is claimed back to `running` (`claimWaitingAgentRun`) and goes on, in
 * any process, under the same run id, so a chat following it sees one stream.
 */

export const AGENT_RUN_SUBJECT_KIND = 'base_ai_agent_runs';

export type AgentRunTrigger = 'chat' | 'job';
export type AgentRunStatus = 'running' | 'waiting_approval' | 'completed' | 'failed' | 'stopped' | 'interrupted';
export type AgentRunEndStatus = Exclude<AgentRunStatus, 'running' | 'waiting_approval' | 'interrupted'>;
const END_STATUSES = new Set<string>(['completed', 'failed', 'stopped', 'interrupted']);

/** One event on a run's stream; `seq` is set when the event is stored (text deltas are not). */
export type AgentRunStreamItem = { seq?: number; event: Record<string, unknown> };
type Listener = (item: AgentRunStreamItem) => void;

const HEARTBEAT_MS = 3_000;
/** A run whose heartbeat is older than this, and that no process runs, was cut off. */
const STALE_MS = 30_000;
/** Bigger stored events keep their small fields only. */
const MAX_STORED_EVENT_CHARS = 64_000;

type LiveRun = {
  userId: number;
  controller: AbortController;
  listeners: Set<Listener>;
};

const liveRuns = new Map<string, LiveRun>();
let testSequelize: Sequelize | null = null;

export const configureAgentRunsSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const runModel = () => getAiAgentRunModel(db());

const storedEvent = (event: Record<string, unknown>): Record<string, unknown> => {
  if (JSON.stringify(event).length <= MAX_STORED_EVENT_CHARS) return event;
  const small = Object.fromEntries(Object.entries(event).filter(([, value]) => (
    value === null || typeof value === 'number' || typeof value === 'boolean'
    || (typeof value === 'string' && value.length <= 2_000)
  )));
  return { ...small, truncated: true };
};

/**
 * #31 decision 27 — a run still going (running with a fresh heartbeat, or running in this
 * process) or waiting for the user's approval. Deleting a chat leaves such a run alone.
 */
export const isAgentRunActive = (
  row: { runKey: string; status: string; heartbeatAt: Date | string | null },
  now: Date = new Date(),
): boolean => {
  if (row.status === 'waiting_approval') return true;
  if (row.status !== 'running') return false;
  if (liveRuns.has(row.runKey)) return true;
  const heartbeatAt = row.heartbeatAt ? new Date(row.heartbeatAt).getTime() : 0;
  return now.getTime() - heartbeatAt <= STALE_MS;
};

export type AgentRunHandle = {
  runId: string;
  signal: AbortSignal;
  /** Sends an event to everyone watching the run, storing it first (text deltas are not stored). */
  publish: (event: Record<string, unknown>) => Promise<void>;
  /** Ends the run once every event before it is stored. */
  end: (status: AgentRunEndStatus, error?: string) => Promise<void>;
  /** #31 — the run waits for the user's approval: saves `resumeState` and lets go of the run. */
  pause: (resumeState: string) => Promise<void>;
};

export const startAgentRun = async (input: {
  userId: number;
  trigger: AgentRunTrigger;
  chatSessionId?: number;
}): Promise<AgentRunHandle> => {
  const runId = randomUUID();
  await runModel().create({
    runKey: runId,
    userId: String(input.userId),
    chatSessionId: input.chatSessionId ? String(input.chatSessionId) : null,
    trigger: input.trigger,
    status: 'running',
  });
  return openRunHandle(runId, input.userId, async (emit) => {
    await emit('created', { payload: { trigger: input.trigger, chatSessionId: input.chatSessionId ?? null } });
  });
};

type RunEventEmitter = (eventKind: 'created' | 'status.changed' | 'agent.event', fields: {
  payload: Record<string, unknown>;
  fromValue?: string;
  toValue?: string;
}) => ReturnType<typeof emitRecordEvent>;

/** The live side of a running run in this process: events, heartbeat, Stop, end and pause. */
const openRunHandle = async (
  runId: string,
  userId: number,
  opening: (emit: RunEventEmitter) => Promise<void>,
): Promise<AgentRunHandle> => {
  // Each stretch of a run (start, every resume) numbers its events under its own key.
  const stretchKey = randomUUID();
  let eventCount = 0;
  const emit: RunEventEmitter = (eventKind, fields) => {
    eventCount += 1;
    return emitRecordEvent({
      subjectKind: AGENT_RUN_SUBJECT_KIND,
      subjectId: runId,
      eventKind,
      source: 'patch',
      actorKind: 'agent',
      actorUserId: userId,
      inProcess: true,
      idempotencyKey: `agent-run:${runId}:${stretchKey}:${eventCount}`,
      payload: fields.payload,
      ...(eventKind === 'status.changed'
        ? { field: 'status', fromValue: { value: fields.fromValue }, toValue: { value: fields.toValue } }
        : {}),
    });
  };
  await opening(emit);

  const live: LiveRun = { userId, controller: new AbortController(), listeners: new Set() };
  liveRuns.set(runId, live);
  const deliver = (item: AgentRunStreamItem) => {
    for (const listener of live.listeners) {
      try {
        listener(item);
      } catch (error) {
        logger.warn('AgentRuns', 'A run listener failed', { runId, error });
      }
    }
  };

  // Heartbeat: shows the run is alive, and picks up a Stop written by another process.
  const heartbeat = setInterval(() => {
    void (async () => {
      const row = await runModel().findOne({ where: { runKey: runId } });
      if (row?.cancelRequestedAt) live.controller.abort();
      await runModel().update({ heartbeatAt: new Date() }, { where: { runKey: runId } });
    })().catch((error) => logger.warn('AgentRuns', 'Run heartbeat failed', { runId, error }));
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  // Events reach watchers in the order they were published, each after it is stored.
  let chain: Promise<void> = Promise.resolve();
  const enqueue = (work: () => Promise<void>): Promise<void> => {
    chain = chain.then(work, work);
    return chain;
  };
  let ended = false;

  return {
    runId,
    signal: live.controller.signal,
    publish: (event) => enqueue(async () => {
      if (event.type === 'text_delta') {
        deliver({ event });
        return;
      }
      try {
        const row = await emit('agent.event', { payload: { event: storedEvent(event) } });
        deliver({ seq: row ? Number(row.subjectSeq) : undefined, event });
      } catch (error) {
        logger.warn('AgentRuns', 'Could not store a run event', { runId, error });
        deliver({ event });
      }
    }),
    end: (status, error) => enqueue(async () => {
      if (ended) return;
      ended = true;
      clearInterval(heartbeat);
      try {
        await runModel().update(
          { status, endedAt: new Date(), error: error ? error.slice(0, 4_000) : null, resumeState: null },
          { where: { runKey: runId } },
        );
        const row = await emit('status.changed', { payload: { status }, fromValue: 'running', toValue: status });
        deliver({ seq: row ? Number(row.subjectSeq) : undefined, event: { type: 'run_ended', status } });
      } catch (endError) {
        logger.warn('AgentRuns', 'Could not record the end of a run', { runId, endError });
        deliver({ event: { type: 'run_ended', status } });
      } finally {
        liveRuns.delete(runId);
        live.listeners.clear();
      }
    }),
    pause: (resumeState) => enqueue(async () => {
      if (ended) return;
      ended = true;
      clearInterval(heartbeat);
      try {
        await runModel().update({ status: 'waiting_approval', resumeState }, { where: { runKey: runId } });
        const row = await emit('status.changed', { payload: { status: 'waiting_approval' }, fromValue: 'running', toValue: 'waiting_approval' });
        deliver({ seq: row ? Number(row.subjectSeq) : undefined, event: { type: 'run_status', status: 'waiting_approval' } });
      } finally {
        liveRuns.delete(runId);
        live.listeners.clear();
      }
    }),
  };
};

/**
 * #31 — takes a waiting run back to `running` for one process, with its saved state. Null when
 * the run is not waiting (still pausing, already resumed elsewhere, stopped or ended).
 */
export const claimWaitingAgentRun = async (runId: string): Promise<{
  handle: AgentRunHandle;
  userId: number;
  chatSessionId: number | null;
  resumeState: string;
} | null> => {
  const row = await runModel().findOne({ where: { runKey: runId } });
  if (!row || row.status !== 'waiting_approval' || !row.resumeState) return null;
  const [claimed] = await runModel().update(
    { status: 'running', heartbeatAt: new Date(), resumeState: null },
    { where: { runKey: runId, status: 'waiting_approval' } },
  );
  if (claimed !== 1) return null;
  const userId = Number(row.userId);
  const handle = await openRunHandle(runId, userId, async (emit) => {
    await emit('status.changed', { payload: { status: 'running' }, fromValue: 'waiting_approval', toValue: 'running' });
  });
  return {
    handle,
    userId,
    chatSessionId: row.chatSessionId ? Number(row.chatSessionId) : null,
    resumeState: row.resumeState,
  };
};

/** #31 — the saved state of a run, while it waits or is being paused (null otherwise). */
export const readAgentRunResumeState = async (runId: string): Promise<{ status: string; userId: number; resumeState: string | null } | null> => {
  const row = await runModel().findOne({ where: { runKey: runId } });
  return row ? { status: row.status, userId: Number(row.userId), resumeState: row.resumeState } : null;
};

/**
 * #31 — changes the saved state of a waiting run; `change` gets the current JSON and returns the
 * new one. Retries when another request changed it at the same time.
 */
export const updateWaitingAgentRunState = async (
  runId: string,
  change: (resumeState: string) => string | null,
): Promise<string | null> => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const row = await runModel().findOne({ where: { runKey: runId } });
    if (!row || row.status !== 'waiting_approval' || !row.resumeState) return null;
    const next = change(row.resumeState);
    if (next === null) return null;
    // eslint-disable-next-line no-await-in-loop
    const [updated] = await runModel().update(
      { resumeState: next },
      { where: { runKey: runId, status: 'waiting_approval', resumeState: row.resumeState } },
    );
    if (updated === 1) return next;
  }
  return null;
};

/** #31 — the user's waiting runs (newest first), to find the one an approval belongs to. */
export const listWaitingAgentRuns = async (userId: number): Promise<Array<{ runId: string; resumeState: string }>> => {
  const rows = await runModel().findAll({
    where: { userId: String(userId), status: 'waiting_approval' },
    order: [['startedAt', 'DESC']],
    limit: 50,
  });
  return rows.flatMap((row) => (row.resumeState ? [{ runId: row.runKey, resumeState: row.resumeState }] : []));
};

/** Watches a run running in this process; null when it is not running here. */
export const subscribeAgentRun = (runId: string, listener: Listener): (() => void) | null => {
  const live = liveRuns.get(runId);
  if (!live) return null;
  live.listeners.add(listener);
  return () => {
    live.listeners.delete(listener);
  };
};

export type AgentRunRecord = {
  runId: string;
  userId: number;
  chatSessionId: number | null;
  trigger: string;
  status: AgentRunStatus;
  error: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
};

/** The run, with a run whose process went away (no heartbeat, not running here) marked interrupted. */
export const readAgentRun = async (runId: string): Promise<AgentRunRecord | null> => {
  const row = await runModel().findOne({ where: { runKey: runId } });
  if (!row) return null;
  let status = row.status as AgentRunStatus;
  if (status === 'running' && !liveRuns.has(runId)) {
    const heartbeatAt = row.heartbeatAt ? new Date(row.heartbeatAt).getTime() : 0;
    if (Date.now() - heartbeatAt > STALE_MS) {
      status = 'interrupted';
      await runModel().update({ status, endedAt: new Date() }, { where: { runKey: runId, status: 'running' } });
    }
  }
  return {
    runId,
    userId: Number(row.userId),
    chatSessionId: row.chatSessionId ? Number(row.chatSessionId) : null,
    trigger: row.trigger,
    status,
    error: row.error,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };
};

/** Stored stream events after `afterSeq`, oldest first; the end of the run comes as `run_ended`. */
export const listAgentRunEvents = async (runId: string, afterSeq: number): Promise<AgentRunStreamItem[]> => {
  const rows = await getRecordEventModel(db()).findAll({
    where: {
      subjectKind: AGENT_RUN_SUBJECT_KIND,
      subjectId: runId,
      subjectSeq: { [Op.gt]: afterSeq },
      eventKind: { [Op.in]: ['agent.event', 'status.changed'] },
    },
    order: [['subjectSeq', 'ASC']],
  });
  return rows.map((row) => {
    const payload = row.payload ? JSON.parse(row.payload) as { event?: Record<string, unknown>; status?: string } : {};
    // #31 — waiting for approval and going on again are not the end of the run.
    const event = row.eventKind === 'status.changed'
      ? { type: END_STATUSES.has(String(payload.status)) ? 'run_ended' : 'run_status', status: payload.status }
      : payload.event ?? {};
    return { seq: Number(row.subjectSeq), event };
  });
};

/**
 * #31 — the run, when `userId` started it; another user's run is `null`, as a missing one is, so
 * the routes answer 404 and never tell that it exists. Admins are no exception.
 */
export const readAgentRunOwnedBy = async (runId: string, userId: number): Promise<AgentRunRecord | null> => {
  const run = await readAgentRun(runId);
  return run && run.userId === userId ? run : null;
};

export type StopAgentRunResult = 'stopped' | 'not_found' | 'ended';

/** Only the user who started a run can stop it (another user's is not found); it may run in another process. */
export const stopAgentRun = async (runId: string, userId: number): Promise<StopAgentRunResult> => {
  const run = await readAgentRunOwnedBy(runId, userId);
  if (!run) return 'not_found';
  if (run.status === 'waiting_approval') {
    // #31 — no process holds a waiting run: end it here and close its approval records.
    const row = await runModel().findOne({ where: { runKey: runId } });
    const [stopped] = await runModel().update(
      { status: 'stopped', endedAt: new Date(), resumeState: null },
      { where: { runKey: runId, status: 'waiting_approval' } },
    );
    if (stopped !== 1) return 'ended';
    await emitRecordEvent({
      subjectKind: AGENT_RUN_SUBJECT_KIND,
      subjectId: runId,
      eventKind: 'status.changed',
      source: 'patch',
      actorKind: 'user',
      actorUserId: userId,
      inProcess: true,
      idempotencyKey: `agent-run:${runId}:stopped-while-waiting`,
      payload: { status: 'stopped' },
      field: 'status',
      fromValue: { value: 'waiting_approval' },
      toValue: { value: 'stopped' },
    });
    for (const recordId of pendingApprovalRecordIds(row?.resumeState ?? null)) {
      // eslint-disable-next-line no-await-in-loop
      await closeEndoApprovalRecord(recordId).catch(() => undefined);
    }
    return 'stopped';
  }
  if (run.status !== 'running') return 'ended';
  await runModel().update({ cancelRequestedAt: new Date() }, { where: { runKey: runId } });
  liveRuns.get(runId)?.controller.abort();
  return 'stopped';
};

/** The Inbox record ids of the approvals a saved run waits for. */
export const pendingApprovalRecordIds = (resumeState: string | null): string[] => {
  if (!resumeState) return [];
  try {
    const parsed = JSON.parse(resumeState) as { pause?: { approvals?: Array<{ recordId?: unknown }> } };
    return (parsed.pause?.approvals ?? []).flatMap((approval) => (typeof approval.recordId === 'string' ? [approval.recordId] : []));
  } catch {
    return [];
  }
};
