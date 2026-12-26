import { logger } from '../../core/logging/Logger';
import { enqueueRetentionJob, hasRetentionJobSince } from '../domain/jobs/jobRepository';
import { DATA_RETENTION_JOB_TYPE, LOG_RETENTION_JOB_TYPE } from '../domain/retention/retentionExecutor';

/**
 * #326 — once a day, on the worker leader only (started with the cluster background workers), moves application and
 * sign-in logs older than the retention setting to their archive, as the admin's "run now" does. Record events and
 * message dispatches still wait for an admin: they feed the Timeline. A second job removes finished jobs, notifications,
 * API calls and workflow runs after their own periods (`dataRetentionExecutor`).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 15 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
let sweepTimer: ReturnType<typeof setTimeout> | undefined;

/** Enqueues each job unless one was enqueued in the last day, so restarts and a new leader do not repeat it. */
export const sweepLogRetentionOnce = async (now: Date = new Date()): Promise<boolean> => {
  let isEnqueued = false;
  for (const jobType of [LOG_RETENTION_JOB_TYPE, DATA_RETENTION_JOB_TYPE] as const) {
    if (await hasRetentionJobSince(jobType, new Date(now.getTime() - DAY_MS))) continue;
    await enqueueRetentionJob({ jobType, dryRun: false });
    isEnqueued = true;
  }
  return isEnqueued;
};

export const startLogRetentionSweep = (): void => {
  if (sweepTimer) return;
  const schedule = (delayMs: number) => {
    sweepTimer = setTimeout(() => {
      void sweepLogRetentionOnce()
        .catch((error: unknown) => {
          logger.warn('LogRetention', error instanceof Error ? error.message : String(error));
        })
        .finally(() => {
          if (sweepTimer) schedule(CHECK_INTERVAL_MS);
        });
    }, delayMs);
    sweepTimer.unref?.();
  };
  schedule(FIRST_SWEEP_DELAY_MS);
};

export const stopLogRetentionSweep = (): void => {
  if (!sweepTimer) return;
  clearTimeout(sweepTimer);
  sweepTimer = undefined;
};
