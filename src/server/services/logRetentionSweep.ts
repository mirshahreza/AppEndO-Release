import { logger } from '../../core/logging/Logger';
import { enqueueRetentionJob, hasRetentionJobSince } from '../domain/jobs/jobRepository';
import { LOG_RETENTION_JOB_TYPE } from '../domain/retention/retentionExecutor';

/**
 * #326 — once a day, on the worker leader only (started with the cluster background workers), moves application and
 * sign-in logs older than the retention setting to their archive, as the admin's "run now" does. Record events and
 * message dispatches still wait for an admin: they feed the Timeline.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 15 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
let sweepTimer: ReturnType<typeof setTimeout> | undefined;

/** Enqueues the job unless one was enqueued in the last day, so restarts and a new leader do not repeat it. */
export const sweepLogRetentionOnce = async (now: Date = new Date()): Promise<boolean> => {
  if (await hasRetentionJobSince(LOG_RETENTION_JOB_TYPE, new Date(now.getTime() - DAY_MS))) return false;
  await enqueueRetentionJob({ jobType: LOG_RETENTION_JOB_TYPE, dryRun: false });
  return true;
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
