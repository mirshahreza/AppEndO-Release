import { logger } from '../../../core/logging/Logger';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../shared/api/contracts/ai/constants';

/**
 * #31 decision 27 — once a day, on the worker leader only (started with the cluster background
 * workers), deletes chats older than `agent.chatRetentionDays` (0 keeps them forever) with
 * everything that holds their content (`runChatRetention`). Logs the count, never the content.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 10 * 60 * 1000;
let sweepTimer: ReturnType<typeof setTimeout> | undefined;

const readRetentionDays = async (): Promise<number> => {
  const { aiManager } = await import('../../../core/ai/AiManager');
  return aiManager.getSettings()?.agent?.chatRetentionDays ?? DEFAULT_AI_AGENT_SETTINGS.chatRetentionDays ?? 0;
};

export const sweepChatRetentionOnce = async (): Promise<void> => {
  const days = await readRetentionDays();
  const { runChatRetention } = await import('./chatSessionPurge.service');
  const result = await runChatRetention(days);
  if (result.deleted > 0 || result.skippedActive > 0) {
    logger.info(
      'ChatRetention',
      `Deleted ${result.deleted} chats (retention ${days} days); kept ${result.skippedActive} with an active run.`,
    );
  }
};

export const startChatRetentionSweep = (): void => {
  if (sweepTimer) return;
  const schedule = (delayMs: number) => {
    sweepTimer = setTimeout(() => {
      void sweepChatRetentionOnce()
        .catch((error: unknown) => {
          logger.warn('ChatRetention', error instanceof Error ? error.message : String(error));
        })
        .finally(() => {
          if (sweepTimer) schedule(DAY_MS);
        });
    }, delayMs);
    sweepTimer.unref?.();
  };
  schedule(FIRST_SWEEP_DELAY_MS);
};

export const stopChatRetentionSweep = (): void => {
  if (!sweepTimer) return;
  clearTimeout(sweepTimer);
  sweepTimer = undefined;
};
