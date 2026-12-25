import { logger } from '../../../core/logging/Logger';

const running = new Set<Promise<void>>();

/**
 * Work that must not show in the answer or its timing, such as mail that is only sent when an account
 * exists (#327, L8). A failure is logged, never returned to the caller.
 */
export const runInBackground = (what: string, work: () => Promise<void>): void => {
  const task: Promise<void> = Promise.resolve()
    .then(work)
    .catch((error: unknown) => {
      logger.error('Auth', `${what} failed.`, { reason: error instanceof Error ? error.message : 'unknown' });
    })
    .finally(() => running.delete(task));
  running.add(task);
};

export const waitForBackgroundWork = async (): Promise<void> => {
  while (running.size > 0) await Promise.all(running);
};
