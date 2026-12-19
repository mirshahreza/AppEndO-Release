/** Max inlined entity block chars (CACL-Q11 — aligned with project-notes compaction style). */
export const MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS = 12_000;

const TRUNCATION_HINT = '… [Attached record truncated — open the record in the app for the full text.]';

export const truncateChatContextEntityBlock = (
  block: string,
): { text: string; truncated: boolean } => {
  const trimmed = block.trim();
  if (trimmed.length <= MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS) {
    return { text: trimmed, truncated: false };
  }
  const sliceBudget = Math.max(0, MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS - TRUNCATION_HINT.length);
  return {
    text: `${trimmed.slice(0, sliceBudget)}${TRUNCATION_HINT}`,
    truncated: true,
  };
};