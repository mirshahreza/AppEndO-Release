import { logger } from '../../../core/logging/Logger';

/**
 * #290 — once a day, on the worker leader only (started with the cluster background workers), reads the
 * signed package catalog and tells the admins about each new platform or package version once.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 5 * 60 * 1000;
let sweepTimer: ReturnType<typeof setTimeout> | undefined;

export const startPackageUpdateSweep = (): void => {
  if (sweepTimer) return;
  const schedule = (delayMs: number) => {
    sweepTimer = setTimeout(() => {
      void import('./packageUpdates.service')
        .then(({ runDailyPackageUpdateCheck }) => runDailyPackageUpdateCheck())
        .catch((error: unknown) => {
          logger.warn('PackageUpdates', error instanceof Error ? error.message : String(error));
        })
        .finally(() => {
          if (sweepTimer) schedule(DAY_MS);
        });
    }, delayMs);
    sweepTimer.unref?.();
  };
  schedule(FIRST_SWEEP_DELAY_MS);
};

export const stopPackageUpdateSweep = (): void => {
  if (!sweepTimer) return;
  clearTimeout(sweepTimer);
  sweepTimer = undefined;
};
