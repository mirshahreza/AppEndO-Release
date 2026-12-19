import { logger } from '../../../core/logging/Logger';
import type { AiChatContextEntityRef } from '../../../shared/api/contracts/ai/chatContextEntity';
import type { AuthRequestContext } from '../../middleware/auth.middleware';

export type ContextualChatLaunchAuditInput = {
  auth?: AuthRequestContext;
  contextEntity: AiChatContextEntityRef;
  channel: 'agent' | 'ask' | 'chat';
  launchSource?: string;
};

/**
 * CACL-Q10 — structured audit when a chat turn loads an attached record (first-party log;
 * not a record-event; subject history stays domain-scoped).
 */
export const auditContextualChatLaunch = (input: ContextualChatLaunchAuditInput): void => {
  const userId = input.auth?.userId != null ? String(input.auth.userId) : 'anonymous';
  logger.info('CaclLaunch', 'User opened AppEndO with attached record', {
    userId,
    entityType: input.contextEntity.type,
    entityId: input.contextEntity.id,
    channel: input.channel,
    launchSource: input.launchSource?.trim() || undefined,
  });
};