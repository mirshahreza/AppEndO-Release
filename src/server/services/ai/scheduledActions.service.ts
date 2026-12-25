import { randomUUID } from 'node:crypto';
import { Op, type Sequelize } from 'sequelize';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { isValidTimeZone } from '../../../core/ai/agent/runCultureContext';
import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';
import {
  SCHEDULED_ACTION_MAX_ACTIVE,
  SCHEDULED_AGENT_MIN_MINUTES,
  SCHEDULED_CORE_EVENTS,
  SCHEDULED_REMINDER_MIN_MINUTES,
  scheduleEventTitleKey,
  type MyScheduledAction,
  type Schedule,
  type ScheduledActionKind,
  type ScheduledActionStatus,
  type ScheduledRun,
  type ScheduledRunStatus,
} from '../../../shared/api/contracts/ai/scheduledAction';
import { nextCronTimes } from '../../../shared/lib/cronCalendar';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import {
  getScheduledActionModel,
  getScheduledRunModel,
  type ScheduledActionAttributes,
  type ScheduledRunAttributes,
} from '../../domain/ai/scheduledActionSequelizeModels';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { HttpError } from '../../errors/HttpError';
import { stopAgentRun } from './agentRuns';
import { listOwnDelegatedGrants, readOwnDelegatedGrant, revokeOwnDelegatedGrant } from './delegatedGrants.service';
import { WORK_DEPENDENCY_MESSAGES, workDependencyProblem } from './workDependencies';

/**
 * #203 — what a user asked to happen later: reminders, and work the assistant does without them
 * under a grant. Level `owned` (docs/standards/my-ownership.md): every read and change takes the
 * owner from the session, and another user's action is 404. `scheduledActionRunner.ts` runs them.
 * Design: docs/architecture/scheduled-actions.md.
 */

export const SCHEDULED_ACTION_SUBJECT = 'base_ai_scheduled_actions';
const MINUTE_MS = 60_000;
/** Runs of a year at the shortest interval would be too many to look at; the pattern shows earlier. */
const INTERVAL_SAMPLE = 60;

let testSequelize: Sequelize | null = null;

export const configureScheduledActionsSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

export const scheduledActionsDb = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
export const actionModel = () => getScheduledActionModel(scheduledActionsDb());
export const runModel = () => getScheduledRunModel(scheduledActionsDb());

const iso = (value: Date | string | null): string | null => (value ? new Date(value).toISOString() : null);

const scheduleOf = (row: ScheduledActionAttributes): Schedule => {
  if (row.triggerKind === 'cron') return { kind: 'cron', cron: row.cron ?? '', timeZone: row.timeZone, ...(row.calendar === 'jalali' ? { calendar: 'jalali' as const } : {}) };
  if (row.triggerKind === 'event') return { kind: 'event', eventType: row.eventType ?? '', timeZone: row.timeZone };
  return { kind: 'once', at: iso(row.runAt) ?? '', timeZone: row.timeZone };
};

/** The next times of a schedule after `from`; an event has none. */
export const nextRunsOf = (schedule: Schedule, count: number, from: Date = new Date()): Date[] => {
  if (schedule.kind === 'event') return [];
  if (schedule.kind === 'once') return new Date(schedule.at) > from ? [new Date(schedule.at)] : [];
  if (schedule.cron.trim().split(/\s+/).length !== 5) throw new Error('Cron must have exactly 5 fields.');
  return nextCronTimes(schedule, count, from);
};

const CORE_EVENT_SUMMARIES: Record<typeof SCHEDULED_CORE_EVENTS[number], string> = {
  workflow: 'A workflow notifies the user.',
  'workflow.escalation': 'A task of the user is overdue.',
  'workflow.comment': 'Someone mentions the user in a comment.',
};

/** What can happen to a user that their work can wait for: from the platform and from installed packages. */
export const listUserEvents = (): Array<{ eventType: string; titleKey: string; summary: string }> => [
  ...SCHEDULED_CORE_EVENTS.map((eventType) => ({ eventType, summary: CORE_EVENT_SUMMARIES[eventType] })),
  ...agentRegistry.listEvents().map((event) => ({ eventType: event.id, summary: event.summary })),
].map((event) => ({ ...event, titleKey: scheduleEventTitleKey(event.eventType) }));

/** Checks a schedule a user asked for; throws 400 with what is wrong. Returns its next times. */
export const checkSchedule = (schedule: Schedule, kind: ScheduledActionKind, now: Date = new Date()): Date[] => {
  if (!isValidTimeZone(schedule.timeZone)) throw new HttpError(400, `Unknown time zone "${schedule.timeZone}".`);
  if (schedule.kind === 'event') {
    if (kind === 'reminder') throw new HttpError(400, 'A reminder needs a time.');
    if (!listUserEvents().some((event) => event.eventType === schedule.eventType)) {
      throw new HttpError(400, `Unknown event "${schedule.eventType}". See core.mySchedules.events for what can happen.`);
    }
    return [];
  }
  let runs: Date[];
  try {
    runs = nextRunsOf(schedule, INTERVAL_SAMPLE, now);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : 'Invalid schedule.');
  }
  if (runs.length === 0) throw new HttpError(400, 'The time is already past.');
  const minutes = kind === 'reminder' ? SCHEDULED_REMINDER_MIN_MINUTES : SCHEDULED_AGENT_MIN_MINUTES;
  if (runs.some((at, index) => index > 0 && at.getTime() - runs[index - 1]!.getTime() < minutes * MINUTE_MS)) {
    throw new HttpError(400, `It may run at most every ${minutes} minutes.`);
  }
  return runs;
};

const toRun = (row: ScheduledRunAttributes): ScheduledRun => ({
  id: row.runKey,
  status: row.status as ScheduledRunStatus,
  reason: row.reason,
  dueAt: iso(row.dueAt)!,
  late: Boolean(row.isLate),
  attempt: row.attempt,
  result: row.resultText,
  error: row.error,
  startedAt: iso(row.startedAt),
  finishedAt: iso(row.finishedAt),
});

const toMine = (row: ScheduledActionAttributes, lastRun: ScheduledRunAttributes | null, endedGrants: ReadonlySet<string>): MyScheduledAction => {
  // Taking the permission back ends the work, also before the next run finds out.
  const ended = Boolean(row.grantKey && endedGrants.has(row.grantKey)) && row.status !== 'done';
  return {
    id: row.actionKey,
    kind: row.kind === 'agent' ? 'agent' : 'reminder',
    title: row.title,
    instructions: row.instructions,
    schedule: scheduleOf(row),
    status: ended ? 'stopped' : row.status as ScheduledActionStatus,
    statusReason: ended ? 'revoked' : row.statusReason,
    grantId: row.grantKey,
    nextRunAt: ended || row.status !== 'active' ? null : iso(row.nextRunAt),
    lastRunAt: iso(row.lastRunAt),
    createdAt: iso(row.createdAt)!,
    lastRun: lastRun ? toRun(lastRun) : null,
  };
};

const revokedGrantIds = async (ownerUserId: number): Promise<Set<string>> => new Set(
  (await listOwnDelegatedGrants(ownerUserId)).filter((grant) => grant.status === 'revoked').map((grant) => grant.id),
);

const lastRunOf = async (actionId: string): Promise<ScheduledRunAttributes | null> => (
  await runModel().findOne({ where: { actionId }, order: [['id', 'DESC']] })
)?.get({ plain: true }) as ScheduledRunAttributes | undefined ?? null;

const ownRow = async (actionKey: string, ownerUserId: number) => {
  const row = await actionModel().findOne({ where: { actionKey, ownerUserId: String(ownerUserId) } });
  if (!row) throw new HttpError(404, 'Scheduled work not found.');
  return row;
};

export const listOwnScheduledActions = async (ownerUserId: number): Promise<MyScheduledAction[]> => {
  const [rows, ended] = await Promise.all([
    actionModel().findAll({ where: { ownerUserId: String(ownerUserId) }, order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: 200 }),
    revokedGrantIds(ownerUserId),
  ]);
  return Promise.all(rows.map(async (row) => (
    toMine(row.get({ plain: true }) as ScheduledActionAttributes, await lastRunOf(row.id), ended)
  )));
};

export const readOwnScheduledAction = async (actionKey: string, ownerUserId: number): Promise<MyScheduledAction & { runs: ScheduledRun[] }> => {
  const row = await ownRow(actionKey, ownerUserId);
  const runs = (await runModel().findAll({ where: { actionId: row.id }, order: [['id', 'DESC']], limit: 20 }))
    .map((run) => run.get({ plain: true }) as ScheduledRunAttributes);
  return {
    ...toMine(row.get({ plain: true }) as ScheduledActionAttributes, runs[0] ?? null, await revokedGrantIds(ownerUserId)),
    runs: runs.map(toRun),
  };
};

/** Throws 409 when the user already has as many as allowed. */
export const assertRoomForScheduledAction = async (ownerUserId: number): Promise<void> => {
  const active = await actionModel().count({ where: { ownerUserId: String(ownerUserId), status: { [Op.in]: ['active', 'paused'] } } });
  if (active >= SCHEDULED_ACTION_MAX_ACTIVE) {
    throw new HttpError(409, `You already have ${active} scheduled items (limit ${SCHEDULED_ACTION_MAX_ACTIVE}). Stop one first.`);
  }
};

const recordStatus = async (actionKey: string, from: string, to: string, actorUserId: number | null, reason?: string): Promise<void> => {
  await emitRecordEvent({
    subjectKind: SCHEDULED_ACTION_SUBJECT,
    subjectId: actionKey,
    eventKind: 'status.changed',
    source: 'patch',
    field: 'status',
    fromValue: { value: from },
    toValue: { value: to, ...(reason ? { reason } : {}) },
    actorKind: actorUserId ? 'user' : 'system',
    ...(actorUserId ? { actorUserId } : {}),
  });
};

export const createScheduledAction = async (input: {
  /** Becomes the action id; a grant names it as its subject. */
  actionKey?: string;
  /** The signed-in user; never from the request body. */
  ownerUserId: number;
  kind: ScheduledActionKind;
  title: string;
  instructions: string;
  schedule: Schedule;
  grantId?: string;
  skillId?: string | null;
  modelId?: string;
  audience?: AssistantAudienceScope;
  /** #327 P3 — kept beside the audience, in the same JSON; every run of the action starts with it. */
  fromUntrustedChat?: boolean;
}): Promise<MyScheduledAction> => {
  const [next] = checkSchedule(input.schedule, input.kind);
  await assertRoomForScheduledAction(input.ownerUserId);
  const { schedule } = input;
  const actionKey = input.actionKey ?? randomUUID();
  const row = await actionModel().create({
    actionKey,
    ownerUserId: toDbBigint(input.ownerUserId) as unknown as string,
    kind: input.kind,
    title: input.title.trim().slice(0, 200),
    instructions: input.instructions,
    triggerKind: schedule.kind,
    cron: schedule.kind === 'cron' ? schedule.cron : null,
    runAt: schedule.kind === 'once' ? new Date(schedule.at) : null,
    eventType: schedule.kind === 'event' ? schedule.eventType : null,
    timeZone: schedule.timeZone,
    calendar: schedule.kind === 'cron' && schedule.calendar === 'jalali' ? 'jalali' : null,
    grantKey: input.grantId ?? null,
    skillId: input.skillId ?? null,
    modelId: input.modelId ?? null,
    audience: input.audience || input.fromUntrustedChat
      ? JSON.stringify({ ...input.audience, ...(input.fromUntrustedChat ? { fromUntrustedChat: true } : {}) })
      : null,
    status: 'active',
    nextRunAt: next ?? null,
  });
  await emitRecordEvent({
    subjectKind: SCHEDULED_ACTION_SUBJECT,
    subjectId: actionKey,
    eventKind: 'created',
    source: 'patch',
    actorKind: 'user',
    actorUserId: input.ownerUserId,
    payload: { kind: input.kind, triggerKind: schedule.kind, grantId: input.grantId ?? null },
  });
  return toMine(row.get({ plain: true }) as ScheduledActionAttributes, null, new Set());
};

/** Runs that have not started yet do not start any more. */
const skipPendingRuns = async (actionId: string, reason: string): Promise<void> => {
  const now = new Date();
  await runModel().update({ status: 'skipped', reason, finishedAt: now, updatedAt: now }, { where: { actionId, status: 'pending' } });
};

export const pauseOwnScheduledAction = async (actionKey: string, ownerUserId: number): Promise<MyScheduledAction> => {
  const row = await ownRow(actionKey, ownerUserId);
  const [changed] = await actionModel().update(
    { status: 'paused', statusReason: null, nextRunAt: null, updatedAt: new Date() },
    { where: { id: row.id, status: 'active' } },
  );
  if (changed === 1) {
    await skipPendingRuns(row.id, 'paused');
    await recordStatus(actionKey, 'active', 'paused', ownerUserId);
  } else if (row.status !== 'paused') throw new HttpError(409, 'Only active work can be paused.');
  return readOwnScheduledAction(actionKey, ownerUserId);
};

/** Goes on from now; times that passed while it was paused are not made up for. */
export const resumeOwnScheduledAction = async (actionKey: string, ownerUserId: number): Promise<MyScheduledAction> => {
  const row = await ownRow(actionKey, ownerUserId);
  if (row.status === 'active') return readOwnScheduledAction(actionKey, ownerUserId);
  if (row.status !== 'paused') throw new HttpError(409, 'Only paused work can go on.');
  if (row.grantKey) {
    const grant = await readOwnDelegatedGrant(row.grantKey, ownerUserId);
    if (grant?.status !== 'active') throw new HttpError(409, 'The permission for this work has ended. Renew it first.');
    const problem = workDependencyProblem({ operations: grant.operations, skillId: row.skillId, eventType: row.eventType });
    if (problem) throw new HttpError(409, WORK_DEPENDENCY_MESSAGES[problem]);
  }
  const schedule = scheduleOf(row.get({ plain: true }) as ScheduledActionAttributes);
  const [next] = nextRunsOf(schedule, 1);
  if (!next && schedule.kind !== 'event') throw new HttpError(409, 'The time is already past.');
  const [changed] = await actionModel().update(
    { status: 'active', statusReason: null, failureStreak: 0, nextRunAt: next ?? null, updatedAt: new Date() },
    { where: { id: row.id, status: 'paused' } },
  );
  if (changed === 1) await recordStatus(actionKey, 'paused', 'active', ownerUserId);
  return readOwnScheduledAction(actionKey, ownerUserId);
};

/** Ends it for good: no more runs, the run in progress stops, and its permission ends with it. */
export const stopOwnScheduledAction = async (actionKey: string, ownerUserId: number): Promise<MyScheduledAction> => {
  const row = await ownRow(actionKey, ownerUserId);
  const [changed] = await actionModel().update(
    { status: 'stopped', statusReason: null, nextRunAt: null, updatedAt: new Date() },
    { where: { id: row.id, status: { [Op.ne]: 'stopped' } } },
  );
  if (changed === 1) {
    await skipPendingRuns(row.id, 'stopped');
    if (row.grantKey) await revokeOwnDelegatedGrant(row.grantKey, ownerUserId);
    const going = await runModel().findAll({ where: { actionId: row.id, status: { [Op.in]: ['running', 'waiting_approval'] } } });
    for (const run of going) {
      // eslint-disable-next-line no-await-in-loop
      if (run.agentRunId) await stopAgentRun(run.agentRunId, ownerUserId);
    }
    await recordStatus(actionKey, row.status, 'stopped', ownerUserId);
  }
  return readOwnScheduledAction(actionKey, ownerUserId);
};

/** Stops it and removes it with its runs and their results. */
export const deleteOwnScheduledAction = async (actionKey: string, ownerUserId: number): Promise<void> => {
  await stopOwnScheduledAction(actionKey, ownerUserId);
  const row = await ownRow(actionKey, ownerUserId);
  await scheduledActionsDb().transaction(async (transaction) => {
    await runModel().destroy({ where: { actionId: row.id }, transaction });
    await actionModel().destroy({ where: { id: row.id }, transaction });
    await emitRecordEvent({
      subjectKind: SCHEDULED_ACTION_SUBJECT,
      subjectId: actionKey,
      eventKind: 'deleted',
      source: 'patch',
      actorKind: 'user',
      actorUserId: ownerUserId,
      payload: {},
      transaction,
    });
  });
};

/** The platform pauses or ends an action itself (its permission ended, it keeps failing). */
export const settleActionBySystem = async (row: ScheduledActionAttributes, status: 'paused' | 'stopped', reason: string): Promise<boolean> => {
  const [changed] = await actionModel().update(
    { status, statusReason: reason, nextRunAt: null, updatedAt: new Date() },
    { where: { id: row.id, status: 'active' } },
  );
  if (changed !== 1) return false;
  await recordStatus(row.actionKey, row.status, status, null, reason);
  return true;
};
