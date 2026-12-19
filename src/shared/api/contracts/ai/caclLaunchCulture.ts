import type { AiChatContextEntityType, AiChatLaunchDescriptor } from './chatContextEntity';

/** Culture keys per entity type for CACL v1 (Q13 — templates live in culture overlays, not hardcoded). */
export const CACL_ENTITY_CULTURE_KEYS: Record<
  AiChatContextEntityType,
  { button: string; sessionTitle: string; prompt: string }
> = {
  feedback: {
    button: 'feedback.askAppendo.button',
    sessionTitle: 'feedback.askAppendo.sessionTitle',
    prompt: 'feedback.askAppendo.prompt',
  },
  'work-item': {
    button: 'shell.inbox.workItem.askAppendo.button',
    sessionTitle: 'shell.inbox.workItem.askAppendo.sessionTitle',
    prompt: 'shell.inbox.workItem.askAppendo.prompt',
  },
};

/**
 * Build a launch descriptor from culture keys (surfaces, deep links, generic grid hooks).
 * `source` is diagnostics-only; the server never receives it on chat requests.
 */
export const buildAiChatLaunchDescriptorForEntity = (
  entityType: AiChatContextEntityType,
  entityId: number,
  source: string,
  t: (key: string) => string,
): AiChatLaunchDescriptor | null => {
  if (!Number.isInteger(entityId) || entityId <= 0) return null;
  const keys = CACL_ENTITY_CULTURE_KEYS[entityType];
  if (!keys) return null;
  return {
    source: source.trim() || 'unknown',
    entityType,
    entityId,
    title: t(keys.sessionTitle).replace('{id}', String(entityId)),
    suggestedPrompt: t(keys.prompt),
  };
};