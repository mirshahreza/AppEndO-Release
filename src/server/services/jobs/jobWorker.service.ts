import { logger } from '../../../core/logging/Logger';
import {
  claimNextAgentTaskJob,
  claimNextPendingJob,
  completeJob,
  failJob,
  isJobCancelRequested,
  markJobCancelled,
  noteJobAgentRun,
  parseAgentTaskJobPayload,
  parseDbEnrichmentJobPayload,
  parseServerFunctionJobPayload,
  updateJobProgress,
} from '../../domain/jobs/jobRepository';
import {
  failRun as failEnrichmentRun,
  appendRunLog as appendEnrichmentRunLog,
  cancelRun as cancelEnrichmentRun,
} from '../../domain/db-enrichment/dbEnrichmentRepository';
import type { JobRecord } from '../../domain/jobs/jobTypes';
import type { EdgeDbQueryFn } from '../server-function.service';
import type { DataSourcesService } from '../data-sources.service';
import { executeManagedFunctionForJob } from './jobServerFunctionExecutor';
import { noteScheduledAgentRun, settleScheduledRun } from '../ai/scheduledActionRunner';
import { noteWorkflowStepAgentRun, settleWorkflowStep } from '../ai/workflowAgentSteps.service';
import { executeAgentTaskForJob, type AgentTaskJobResult } from './agentTaskJobExecutor';
import { AgentStoppedError, readActiveAgentStops } from '../ai/agentStopGate';
import { AgentRunTimeoutError, backgroundRunsAtOnce } from './agentRunLimits';
import { runEnrichment } from '../db-enrichment/dbEnrichmentService';
import { findChatSessionForUser, updateChatSession } from '../../domain/ai/chatHistoryRepository';
import { dispatchNotification } from '../notifications/notificationDispatch';
import type { AgentTaskJobEnvelope } from '../../domain/jobs/jobTypes';
import { agentNotice, workReasonText } from '../ai/agentNotices';
import { AgentRunNotDoneError } from './backgroundRunOutcome';
import type { WorkDoneNote } from '../../../shared/api/contracts/ai/workReason';
import { stopAgentRun } from '../ai/agentRuns';

type JobWorkerDeps = {
  edgeDbQuery: EdgeDbQueryFn;
  dataSourcesService: DataSourcesService;
};

const JOB_WORKER_IDLE_POLL_MS = 5000;

let workerActive = false;
let lastDeps: JobWorkerDeps | null = null;
let lastPollMs = JOB_WORKER_IDLE_POLL_MS;

const JOB_WORKER_IDLE_POLL_MAX_MS = 60_000;

/** Idle polls start at 5s and double until 60s. A finished job looks for the next one at once. */
export function jobWorkerBackoffMs(pollIntervalMs: number, streak: number): number {
  const step = Math.max(1, streak);
  const base = Math.max(JOB_WORKER_IDLE_POLL_MS, pollIntervalMs);
  return Math.min(JOB_WORKER_IDLE_POLL_MAX_MS, base * (2 ** (step - 1)));
}

const processEdgeFunctionJob = async (job: JobRecord, deps: JobWorkerDeps) => {
  const envelope = parseServerFunctionJobPayload(job.payload_json);
  if (!envelope?.functionId) {
    await failJob(job.id, 'Job payload is missing server function reference.');
    return;
  }

  const functionId = envelope.functionId;
  const payload = envelope.userPayload;

  await updateJobProgress(job.id, 25, `Running ${functionId}…`);
  if (await isJobCancelRequested(job.id)) {
    await markJobCancelled(job.id);
    return;
  }

  try {
    const result = await executeManagedFunctionForJob(functionId, payload, deps.edgeDbQuery);

    if (await isJobCancelRequested(job.id)) {
      await markJobCancelled(job.id);
      return;
    }

    await updateJobProgress(job.id, 90);
    await completeJob(job.id, result.body);
    logger.info('JobWorker', `Job #${job.id} completed (${functionId}).`, {
      jobId: job.id,
      functionId,
      statusCode: result.statusCode,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Job execution failed.';
    await failJob(job.id, message);
    logger.error('JobWorker', `Job #${job.id} failed: ${message}`, { jobId: job.id, functionId });
  }
};

const AGENT_TASK_NOTIFICATION_BODY_MAX = 500;

/**
 * p-102 — best-effort write-back of a background run's result into the chat session it was
 * launched from, so the user finds the answer already there next time they open it. Deliberately
 * swallows its own errors: a write-back failure must never flip a completed job to failed, and
 * `updateChatSession` does a full `messages` replace (no append primitive exists), so this always
 * re-reads the session immediately before writing — accepted "last write wins" if the user was
 * also chatting live in the same session concurrently (documented limitation, not solved in V1).
 */
const writeAgentTaskResultBackToSession = async (
  envelope: AgentTaskJobEnvelope,
  content: string,
): Promise<void> => {
  if (!envelope.sessionId) return;
  try {
    const session = await findChatSessionForUser(envelope.sessionId, envelope.actorUserId);
    if (!session) return;
    await updateChatSession({
      sessionId: envelope.sessionId,
      userId: envelope.actorUserId,
      actorId: envelope.actorUserId,
      messages: [...session.messages, { role: 'assistant', content }],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error(
      'JobWorker',
      `Failed to write background agent task result back to session ${envelope.sessionId}: ${message}`,
      { taskId: envelope.taskId },
    );
  }
};

/** p-102 — no dedicated background-tasks dashboard in V1; the notification is the result surface. */
const notifyAgentTaskOutcome = async (
  envelope: AgentTaskJobEnvelope,
  outcome: 'completed' | 'failed' | 'waiting_approval',
  body: string,
  note?: WorkDoneNote,
): Promise<void> => {
  try {
    await dispatchNotification({
      userId: envelope.actorUserId,
      title: outcome === 'completed' && envelope.title
        ? note ? await agentNotice(envelope.actorUserId, note === 'no_change' ? 'noChange' : 'someFailed', { title: envelope.title }) : envelope.title
        : await agentNotice(envelope.actorUserId, outcome === 'waiting_approval' ? 'needsApproval' : outcome, { title: envelope.title ?? envelope.taskId }),
      body: body.slice(0, AGENT_TASK_NOTIFICATION_BODY_MAX),
      severity: outcome === 'completed' && note !== 'some_failed' ? 'info' : outcome !== 'failed' ? 'warning' : 'error',
      eventType: 'agent_task',
      metadata: { taskId: envelope.taskId },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('JobWorker', `Failed to notify user of agent task outcome: ${message}`, {
      taskId: envelope.taskId,
    });
  }
};

/** V5 Phase P11 § V5-21 — background agent-task job dispatch. */
const processAgentTaskJob = async (job: JobRecord) => {
  const envelope = parseAgentTaskJobPayload(job.payload_json);
  if (!envelope) {
    await failJob(job.id, 'Job payload is missing a valid agent task envelope.');
    return;
  }

  await updateJobProgress(job.id, 10, 'Running agent task…');
  if (await isJobCancelRequested(job.id)) {
    await markJobCancelled(job.id);
    return;
  }

  let result: AgentTaskJobResult | undefined;
  try {
    result = await executeAgentTaskForJob(envelope, async (runId) => {
      await noteJobAgentRun(job.id, runId);
      if (envelope.scheduled) await noteScheduledAgentRun(envelope.taskId, runId);
      if (envelope.workflowStep) await noteWorkflowStepAgentRun(envelope.taskId, runId);
    });

    if (await isJobCancelRequested(job.id)) {
      if (result.outcome === 'waiting_approval') await stopAgentRun(result.runId, envelope.actorUserId);
      await markJobCancelled(job.id);
      return;
    }

    await updateJobProgress(job.id, 90);
    await completeJob(job.id, result);
    if (result.outcome !== 'completed') {
      logger.info('JobWorker', `Job #${job.id} ended (agent task ${envelope.taskId}: ${result.outcome}).`, {
        jobId: job.id,
        taskId: envelope.taskId,
        runId: result.runId,
      });
      if (result.outcome === 'waiting_approval') {
        if (envelope.scheduled) await settleScheduledRun(envelope.taskId, { status: 'waiting_approval' });
        if (envelope.workflowStep) await settleWorkflowStep(envelope.taskId, { status: 'waiting_approval' });
        await notifyAgentTaskOutcome(envelope, 'waiting_approval', await agentNotice(envelope.actorUserId, 'needsApproval.body'));
      }
      return;
    }
    logger.info('JobWorker', `Job #${job.id} completed (agent task ${envelope.taskId}).`, {
      jobId: job.id,
      taskId: envelope.taskId,
      attemptId: envelope.attemptId,
    });

    if (envelope.workflowStep) {
      // The answer goes to the workflow, which decides what the user hears.
      await settleWorkflowStep(envelope.taskId, { status: 'completed', text: result.text, note: result.note });
      return;
    }
    if (envelope.scheduled) await settleScheduledRun(envelope.taskId, { status: 'completed', text: result.text, note: result.note });
    const noteText = result.note ? await workReasonText(envelope.actorUserId, result.note) : null;
    const told = [noteText, result.text].filter(Boolean).join('\n\n');
    await writeAgentTaskResultBackToSession(envelope, told);
    await notifyAgentTaskOutcome(envelope, 'completed', told, result.note);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Agent task job execution failed.';
    // Not reconciled here — the durable event log (AgentEventStore, P09 § V5-13) already
    // captures exactly how far the run got before failing; a caller resuming with the SAME
    // taskId/attemptId is what reconciles it, not this catch block.
    await failJob(job.id, message);
    logger.error('JobWorker', `Job #${job.id} failed: ${message}`, {
      jobId: job.id,
      taskId: envelope.taskId,
      attemptId: envelope.attemptId,
    });

    const reason = error instanceof AgentRunTimeoutError ? 'timeout' as const : error instanceof AgentStoppedError ? 'admin_stopped' as const : error instanceof AgentRunNotDoneError ? error.reason : null;
    if (envelope.workflowStep) {
      await settleWorkflowStep(envelope.taskId, { status: 'failed', error: message, ...(reason ? { reason } : {}) });
      return;
    }
    if (envelope.scheduled) {
      // The scheduled action tries again or tells the user itself.
      await settleScheduledRun(envelope.taskId, { status: 'failed', error: message, ...(reason ? { reason } : {}) });
      return;
    }
    if (await isJobCancelRequested(job.id)) {
      // The user stopped it: they know.
      await markJobCancelled(job.id);
      return;
    }
    if (error instanceof AgentRunNotDoneError) {
      // The chat keeps the assistant's words, after the platform's own that the work is not done.
      await writeAgentTaskResultBackToSession(envelope, [await workReasonText(envelope.actorUserId, error.reason), error.text].filter(Boolean).join('\n\n'));
    }
    await notifyAgentTaskOutcome(envelope, 'failed', (reason && await workReasonText(envelope.actorUserId, reason)) || message);
  }
};

/** DB Enricher — background schema/data understanding pass, one job per DbEnrichmentRun row. */
const processDbEnrichmentJob = async (job: JobRecord, deps: JobWorkerDeps) => {
  const envelope = parseDbEnrichmentJobPayload(job.payload_json);
  if (!envelope) {
    await failJob(job.id, 'Job payload is missing a valid DB enrichment envelope.');
    return;
  }

  await updateJobProgress(job.id, 5, 'Starting DB enrichment…');
  if (await isJobCancelRequested(job.id)) {
    await markJobCancelled(job.id);
    await cancelEnrichmentRun(envelope.runId).catch(() => undefined);
    return;
  }

  try {
    const outcome = await runEnrichment(envelope, {
      dataSourcesService: deps.dataSourcesService,
      edgeDbQuery: deps.edgeDbQuery,
      isCancelRequested: () => isJobCancelRequested(job.id),
    }, async (processed, total, message) => {
      const progress = total > 0 ? Math.round((processed / total) * 90) + 5 : 50;
      await updateJobProgress(job.id, progress, message);
    });
    if (outcome === 'cancelled') {
      await markJobCancelled(job.id);
      logger.info('JobWorker', `Job #${job.id} cancelled (db enrichment run ${envelope.runId}).`, {
        jobId: job.id,
        runId: envelope.runId,
        dataSourceId: envelope.dataSourceId,
      });
      return;
    }

    await updateJobProgress(job.id, 100, 'Completed');
    await completeJob(job.id, { runId: envelope.runId, dataSourceId: envelope.dataSourceId });
    logger.info('JobWorker', `Job #${job.id} completed (db enrichment run ${envelope.runId}).`, {
      jobId: job.id,
      runId: envelope.runId,
      dataSourceId: envelope.dataSourceId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'DB enrichment job execution failed.';
    await failEnrichmentRun(envelope.runId, message).catch(() => undefined);
    await appendEnrichmentRunLog(envelope.runId, `Failed: ${message}`).catch(() => undefined);
    await failJob(job.id, message);
    logger.error('JobWorker', `Job #${job.id} failed: ${message}`, {
      jobId: job.id,
      runId: envelope.runId,
      dataSourceId: envelope.dataSourceId,
    });
  }
};

const processRetentionJob = async (job: JobRecord) => {
  const { executeRetention } = await import('../../domain/retention/retentionExecutor');
  const dryRun = (() => {
    try {
      const parsed = job.payload_json ? JSON.parse(job.payload_json) as { dryRun?: boolean } : {};
      return Boolean(parsed.dryRun);
    } catch {
      return false;
    }
  })();
  const scope = job.job_type === 'log_retention' ? 'logs' as const : 'recordEvents';
  try {
    const result = await executeRetention({
      scope,
      dryRun,
      jobId: job.id,
    });
    await completeJob(job.id, result);
    logger.info('JobWorker', `Job #${job.id} completed (${job.job_type}).`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Retention job failed.';
    await failJob(job.id, message);
  }
};

const processDataRetentionJob = async (job: JobRecord) => {
  const { executeDataRetention } = await import('../../domain/retention/dataRetentionExecutor');
  try {
    const result = await executeDataRetention(job.id);
    await completeJob(job.id, result);
    logger.info('JobWorker', `Job #${job.id} completed (${job.job_type}).`, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Data retention job failed.';
    await failJob(job.id, message);
    logger.error('JobWorker', `Job #${job.id} failed: ${message}`, { jobId: job.id });
  }
};

const processRecordEventPurgeJob = async (job: JobRecord) => {
  await processRetentionJob({ ...job, job_type: 'record_event_retention' });
};

const processRecordEventIntegrityJob = async (job: JobRecord) => {
  const { runRecordEventIntegrity, RECORD_EVENT_INTEGRITY_JOB_TYPE } = await import(
    '../../domain/record-events/recordEventJobs'
  );
  try {
    const result = await runRecordEventIntegrity();
    await completeJob(job.id, result);
    logger.info('JobWorker', `Job #${job.id} completed (${RECORD_EVENT_INTEGRITY_JOB_TYPE}).`, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Record event integrity check failed.';
    await failJob(job.id, message);
  }
};

/** Runs one claimed job to its end. Never throws. */
const runJob = async (job: JobRecord, deps: JobWorkerDeps): Promise<void> => {
  try {
    if (await isJobCancelRequested(job.id)) {
      await markJobCancelled(job.id);
      if (job.job_type === 'db_enrichment') {
        const envelope = parseDbEnrichmentJobPayload(job.payload_json);
        if (envelope) await cancelEnrichmentRun(envelope.runId).catch(() => undefined);
      }
    } else if (job.job_type === 'edge_function') {
      await processEdgeFunctionJob(job, deps);
    } else if (job.job_type === 'agent_task') {
      await processAgentTaskJob(job);
    } else if (job.job_type === 'db_enrichment') {
      await processDbEnrichmentJob(job, deps);
    } else if (job.job_type === 'record_event_purge') {
      await processRecordEventPurgeJob(job);
    } else if (job.job_type === 'record_event_retention' || job.job_type === 'log_retention') {
      await processRetentionJob(job);
    } else if (job.job_type === 'data_retention') {
      await processDataRetentionJob(job);
    } else if (job.job_type === 'record_event_integrity') {
      await processRecordEventIntegrityJob(job);
    } else {
      await failJob(job.id, `Unsupported job type "${job.job_type}".`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Job worker tick failed.';
    logger.error('JobWorker', message, { jobId: job.id });
  }
};

/**
 * #203 — one queue with its own places. Background agent tasks have theirs, so they neither wait
 * for other jobs nor hold them up; the other kinds still run one after another.
 */
type Lane = {
  name: string;
  claim: () => Promise<JobRecord | undefined>;
  places: () => number;
  running: number;
  filling: boolean;
  /** Something happened while the lane was filling: look once more. */
  again: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  idleStreak: number;
};

const laneOf = (name: string, claim: Lane['claim'], places: Lane['places']): Lane => ({
  name, claim, places, running: 0, filling: false, again: false, timer: null, idleStreak: 0,
});

/** #203 — under an emergency stop the tasks it is for wait in the queue. */
const claimAgentTask = async (): Promise<JobRecord | undefined> => {
  const stops = await readActiveAgentStops();
  if (stops.some((stop) => stop.scope === 'all')) return undefined;
  return claimNextAgentTaskJob(stops.filter((stop) => stop.scope === 'user').map((stop) => Number(stop.targetKey)));
};

const lanes: Lane[] = [
  laneOf('jobs', () => claimNextPendingJob(), () => 1),
  laneOf('agent tasks', claimAgentTask, backgroundRunsAtOnce),
];

const scheduleLane = (lane: Lane, delayMs: number): void => {
  if (lane.timer) clearTimeout(lane.timer);
  lane.timer = null;
  if (!workerActive) return;
  lane.timer = setTimeout(() => {
    lane.timer = null;
    void fillLane(lane);
  }, delayMs);
};

/** Claims jobs until the lane has no free place or nothing waits. One claim at a time per lane. */
const fillLane = async (lane: Lane): Promise<void> => {
  const deps = lastDeps;
  if (!workerActive || !deps) return;
  if (lane.filling) {
    lane.again = true;
    return;
  }
  lane.filling = true;
  try {
    do {
      lane.again = false;
      while (workerActive && lane.running < lane.places()) {
        // eslint-disable-next-line no-await-in-loop
        const job = await lane.claim();
        if (!job) break;
        lane.idleStreak = 0;
        lane.running += 1;
        void runJob(job, deps).finally(() => {
          lane.running -= 1;
          void fillLane(lane);
        });
      }
    } while (lane.again && workerActive);
  } catch (error) {
    logger.error('JobWorker', error instanceof Error ? error.message : 'Job worker tick failed.', { lane: lane.name });
  } finally {
    lane.filling = false;
    // Also with every place taken: an admin may add places while long runs go on.
    if (workerActive && !lane.timer) {
      lane.idleStreak += 1;
      scheduleLane(lane, jobWorkerBackoffMs(lastPollMs, lane.idleStreak));
    }
  }
};

export const startJobWorker = (deps: JobWorkerDeps, pollIntervalMs = JOB_WORKER_IDLE_POLL_MS): void => {
  if (workerActive) return;
  workerActive = true;
  lastDeps = deps;
  lastPollMs = pollIntervalMs;
  for (const lane of lanes) {
    lane.idleStreak = 0;
    void fillLane(lane);
  }

  logger.info('JobWorker', 'Background job worker started.', { pollIntervalMs });
};

export const wakeJobWorker = (): void => {
  if (!workerActive) return;
  for (const lane of lanes) {
    lane.idleStreak = 0;
    if (lane.filling) lane.again = true;
    else scheduleLane(lane, 0);
  }
};

/** Takes no new jobs. What runs already goes on to its end. */
export const stopJobWorker = (): void => {
  workerActive = false;
  for (const lane of lanes) {
    if (lane.timer) clearTimeout(lane.timer);
    lane.timer = null;
  }
};
