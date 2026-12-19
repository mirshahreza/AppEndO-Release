import { logger } from '../../../core/logging/Logger';
import { AI_USAGE_RETENTION_DAYS } from '../../../shared/api/contracts/ai/aiCost';

/**
 * #31 decision 28 — once a day, on the worker leader only (started with the cluster background
 * workers), deletes usage ledger rows (`base_ai_usage`) older than 400 days. Logs the count only.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 15 * 60 * 1000;
let sweepTimer: ReturnType<typeof setTimeout> | undefined;

export const sweepAiUsageRetentionOnce = async (now: Date = new Date()): Promise<number> => {
  const { pruneAiUsageBefore } = await import('../../domain/ai/aiUsageRepository');
  const deleted = await pruneAiUsageBefore(new Date(now.getTime() - AI_USAGE_RETENTION_DAYS * DAY_MS));
  if (deleted > 0) {
    logger.info('AiUsageRetention', `Deleted ${deleted} AI usage rows older than ${AI_USAGE_RETENTION_DAYS} days.`);
  }
  return deleted;
};

export const startAiUsageRetentionSweep = (): void => {
  if (sweepTimer) return;
  const schedule = (delayMs: number) => {
    sweepTimer = setTimeout(() => {
      void sweepAiUsageRetentionOnce()
        .catch((error: unknown) => {
          logger.warn('AiUsageRetention', error instanceof Error ? error.message : String(error));
        })
        .finally(() => {
          if (sweepTimer) schedule(DAY_MS);
        });
    }, delayMs);
    sweepTimer.unref?.();
  };
  schedule(FIRST_SWEEP_DELAY_MS);
};

export const stopAiUsageRetentionSweep = (): void => {
  if (!sweepTimer) return;
  clearTimeout(sweepTimer);
  sweepTimer = undefined;
};
