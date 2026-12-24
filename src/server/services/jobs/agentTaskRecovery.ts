import { logger } from '../../../core/logging/Logger';
import { completeJob, failJob, listRunningAgentTaskJobs, parseAgentTaskJobPayload } from '../../domain/jobs/jobRepository';
import { agentNotice } from '../ai/agentNotices';
import { readAgentRun } from '../ai/agentRuns';
import { dispatchNotification } from '../notifications/notificationDispatch';

/**
 * #203 — background agent tasks whose server stopped in the middle. The job stays `running` with
 * nobody behind it, and would count against its user's share for ever. The agent run's heartbeat
 * tells: a run cut off ends its job as failed and the user is told. It is not started again here;
 * a scheduled run (`scheduledActionRunner.ts`) and a workflow step (`workflowAgentSteps.service.ts`)
 * decide that themselves.
 */

const MINUTE_MS = 60_000;
/** A job that has not even started its agent run after this long is not going to. */
const NO_RUN_GRACE_MS = 10 * MINUTE_MS;
const INTERRUPTED = 'The server stopped while this task was running.';

const agentRunIdOf = (resultJson: string | null): string | null => {
  try {
    const id = resultJson ? (JSON.parse(resultJson) as { runId?: unknown } | null)?.runId : null;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
};

export const settleInterruptedAgentJobs = async (now: Date = new Date()): Promise<number> => {
  const jobs = await listRunningAgentTaskJobs(new Date(now.getTime() - 2 * MINUTE_MS));
  let settled = 0;
  for (const job of jobs) {
    const runId = agentRunIdOf(job.result_json);
    // eslint-disable-next-line no-await-in-loop
    const run = runId ? await readAgentRun(runId) : null;
    if (run?.status === 'running') continue;
    if (!run && job.started_at && now.getTime() - new Date(job.started_at).getTime() < NO_RUN_GRACE_MS) continue;
    settled += 1;
    if (run?.status === 'completed' || run?.status === 'waiting_approval') {
      // eslint-disable-next-line no-await-in-loop
      await completeJob(job.id, { outcome: run.status, runId });
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await failJob(job.id, run?.error ?? INTERRUPTED);
    logger.warn('AgentTaskRecovery', `Job #${job.id} was cut off (${run?.status ?? 'never started'}).`, { jobId: job.id, runId });
    const envelope = parseAgentTaskJobPayload(job.payload_json);
    if (!envelope || envelope.scheduled || envelope.workflowStep || (run && run.status !== 'interrupted')) continue;
    // eslint-disable-next-line no-await-in-loop
    await dispatchNotification({
      userId: envelope.actorUserId,
      // eslint-disable-next-line no-await-in-loop
      title: await agentNotice(envelope.actorUserId, 'failed', { title: envelope.title ?? envelope.taskId }),
      // eslint-disable-next-line no-await-in-loop
      body: await agentNotice(envelope.actorUserId, 'interrupted.body'),
      severity: 'error',
      eventType: 'agent_task',
      metadata: { taskId: envelope.taskId },
    }).catch((error: unknown) => logger.warn('AgentTaskRecovery', 'A notification was not sent', { error }));
  }
  return settled;
};
