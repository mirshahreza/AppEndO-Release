import type { MyBackgroundTask } from '../../../shared/api/contracts/ai/scheduledAction';
import { listAgentTaskJobsOfUser, parseAgentTaskJobPayload, requestJobCancel } from '../../domain/jobs/jobRepository';
import type { JobRecord } from '../../domain/jobs/jobTypes';
import { isWorkDoneNote, workReasonTextKey } from '../../../shared/api/contracts/ai/workReason';
import { HttpError } from '../../errors/HttpError';
import { describeAgentRunFailure } from './agentRunFailure';
import { readAgentRunOwnedBy, stopAgentRun } from './agentRuns';
import { revokeOwnDelegatedGrant } from './delegatedGrants.service';

/**
 * #203 — the tasks a user started from a card to run once, now. They have no table of their own:
 * the background job holds the task, the agent run says how far it is. Planned work and workflow
 * steps run in the same kind of job and are shown elsewhere.
 */

type OwnTask = { job: JobRecord; title: string; grantId: string | undefined; runId: string | null };

const RESULT_MAX = 8_000;

const resultOf = (job: JobRecord): { runId?: unknown; text?: unknown; note?: unknown } => {
  try {
    const parsed: unknown = JSON.parse(job.result_json ?? 'null');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/** By task id, newest first. A task that waited for an approval went on in a new job: that one counts. */
const ownTasks = async (userId: number): Promise<Map<string, OwnTask>> => {
  const tasks = new Map<string, OwnTask>();
  for (const job of await listAgentTaskJobsOfUser(userId)) {
    const envelope = parseAgentTaskJobPayload(job.payload_json);
    if (!envelope || envelope.scheduled || envelope.workflowStep || envelope.actorUserId !== userId || tasks.has(envelope.taskId)) continue;
    const { runId } = resultOf(job);
    tasks.set(envelope.taskId, {
      job,
      title: envelope.title ?? '',
      grantId: envelope.grantId,
      runId: typeof runId === 'string' ? runId : envelope.resumeRunId ?? null,
    });
  }
  return tasks;
};

const stateOf = async ({ job, runId }: OwnTask, userId: number): Promise<{ status: MyBackgroundTask['status']; reason?: string }> => {
  if (job.status === 'cancelled') return { status: 'stopped' };
  const run = runId ? await readAgentRunOwnedBy(runId, userId) : null;
  if (run?.status === 'stopped') return { status: 'stopped' };
  if (run?.status === 'interrupted') return { status: 'failed', reason: 'interrupted' };
  if (job.status === 'pending' || job.status === 'running') return { status: job.status };
  if (job.status === 'failed' || run?.status === 'failed') {
    // The same causes the notification named; anything else keeps its own text.
    const code = describeAgentRunFailure({ status: 'failed', error: job.error_message })?.code;
    return { status: 'failed', ...(code && workReasonTextKey(code) ? { reason: code } : {}) };
  }
  return { status: run?.status === 'waiting_approval' || run?.status === 'running' ? run.status : 'completed' };
};

const toMine = async (id: string, task: OwnTask, userId: number): Promise<MyBackgroundTask> => {
  const { status, reason } = await stateOf(task, userId);
  const { text, note } = resultOf(task.job);
  const over = status === 'completed' || status === 'failed' || status === 'stopped';
  return {
    id,
    title: task.title,
    status,
    startedAt: task.job.created_at,
    finishedAt: over ? task.job.finished_at : null,
    result: status === 'completed' && typeof text === 'string' && text ? text.slice(0, RESULT_MAX) : null,
    reason: reason ?? (status === 'completed' && isWorkDoneNote(note) ? note : null),
    error: status === 'failed' ? task.job.error_message : null,
  };
};

export const listOwnBackgroundTasks = async (userId: number): Promise<MyBackgroundTask[]> => (
  Promise.all([...(await ownTasks(userId))].map(([id, task]) => toMine(id, task, userId)))
);

/** Ends a task that is not over yet, with its permission. What it already did stays done. */
export const stopOwnBackgroundTask = async (taskId: string, userId: number): Promise<MyBackgroundTask> => {
  const task = (await ownTasks(userId)).get(taskId);
  if (!task) throw new HttpError(404, 'Background task not found.');
  // The permission first: from here on no operation of the task starts.
  if (task.grantId) await revokeOwnDelegatedGrant(task.grantId, userId);
  await requestJobCancel(task.job.id);
  if (task.runId) await stopAgentRun(task.runId, userId);
  return toMine(taskId, (await ownTasks(userId)).get(taskId) ?? task, userId);
};
