/**
 * Contextual AI Chat Launch (CACL-0-1, #331 / #443): one record the AppEndO panel can be opened
 * with from a screen that shows a single entity (a Feedback ticket, later a Work Item).
 *
 * The browser only ever sends `{ type, id }` to the server. The server loads the entity itself
 * and checks that the user may read it; entity content never travels from the browser.
 */

/** Entity types the panel can be launched with; each needs a server loader with its own read rules. */
export const AI_CHAT_CONTEXT_ENTITY_TYPES = ['feedback', 'work-item'] as const;

export type AiChatContextEntityType = typeof AI_CHAT_CONTEXT_ENTITY_TYPES[number];

/** What the browser sends with a chat request when the `entity` chip is attached. */
export type AiChatContextEntityRef = {
  type: AiChatContextEntityType;
  id: number;
};

/**
 * What a surface hands to `launchEndoWithEntity`. `title` and `suggestedPrompt` are already
 * translated by the surface (culture keys); the prompt is only put in the composer, never sent.
 */
export type AiChatLaunchDescriptor = {
  /** Which surface launched the panel, e.g. `feedback-inbox`. For diagnostics only. */
  source: string;
  entityType: AiChatContextEntityType;
  entityId: number;
  /** Session title and chip label, e.g. "Ticket #31". */
  title: string;
  /** Editable composer text. Never auto-sent. */
  suggestedPrompt: string;
};

const ENTITY_TYPES = new Set<string>(AI_CHAT_CONTEXT_ENTITY_TYPES);

export const isAiChatContextEntityType = (value: unknown): value is AiChatContextEntityType => (
  typeof value === 'string' && ENTITY_TYPES.has(value)
);

const parsePositiveInteger = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
};

/** Strict parse of a request's `contextEntity`; anything else is dropped (no entity). */
export const normalizeAiChatContextEntityRef = (value: unknown): AiChatContextEntityRef | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as { type?: unknown; id?: unknown };
  if (!isAiChatContextEntityType(record.type)) return undefined;
  const id = parsePositiveInteger(record.id);
  return id === undefined ? undefined : { type: record.type, id };
};

/** A launch descriptor with a usable type, id and title, or `null`. */
export const normalizeAiChatLaunchDescriptor = (value: unknown): AiChatLaunchDescriptor | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const ref = normalizeAiChatContextEntityRef({ type: record.entityType, id: record.entityId });
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!ref || !title) return null;
  return {
    source: typeof record.source === 'string' && record.source.trim() ? record.source.trim() : 'unknown',
    entityType: ref.type,
    entityId: ref.id,
    title,
    suggestedPrompt: typeof record.suggestedPrompt === 'string' ? record.suggestedPrompt : '',
  };
};

export const toAiChatContextEntityRef = (descriptor: AiChatLaunchDescriptor): AiChatContextEntityRef => ({
  type: descriptor.entityType,
  id: descriptor.entityId,
});

/** Compact routing hint for agent tool calls (CACL-Q14). */
export const formatChatContextEntityToolHint = (ref: AiChatContextEntityRef): string => [
  '## Attached record (tool routing)',
  `The user launched this chat from ${ref.type} id ${ref.id}.`,
  'Prefer record-scoped APIs and inbox tools for this id before unrelated searches.',
].join('\n');
