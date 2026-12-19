import { createHash } from 'node:crypto';
import type { ChatWithToolsMessage } from '../IAiProvider';

/**
 * Rolling prompt-cache breakpoint selection for agent loops.
 *
 * Strategy (mirrors the production scheme in vscode-copilot-chat `cacheBreakpoints.ts`):
 * the provider spends one breakpoint on the system prompt (tools render before it, so a
 * system breakpoint caches the tool definitions too); the remaining budget goes, walking
 * backwards from the newest message, to:
 *  - the last tool result of each tool-call round (cache hits *during* the agentic loop,
 *    where the same prefix is re-sent on every iteration), and
 *  - user messages / terminal assistant messages (cache hits across turns).
 *
 * A cache miss at the start of a brand-new turn is expected and accepted; the wins are the
 * per-iteration hits inside a turn, which dominate request volume in agent mode.
 */
export const computeCacheBreakpointIndexes = (
  messages: ChatWithToolsMessage[],
  maxBreakpoints: number,
): Set<number> => {
  const flagged = new Set<number>();
  if (maxBreakpoints <= 0) return flagged;

  let remaining = maxBreakpoints;
  let sawUserMessage = false;

  for (let index = messages.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const message = messages[index];
    if (message.role === 'system' || !message.content?.trim()) continue;

    const nextMessage = messages[index + 1];
    const isLastToolResultInRound = message.role === 'tool' && nextMessage?.role !== 'tool';
    const isTerminalAssistantMessage = message.role === 'assistant'
      && !('toolCalls' in message && message.toolCalls?.length);
    const isCurrentTurnAnchor = !sawUserMessage && (isLastToolResultInRound || message.role === 'user');

    if (isCurrentTurnAnchor || (sawUserMessage && (isTerminalAssistantMessage || isLastToolResultInRound))) {
      flagged.add(index);
      remaining -= 1;
    }

    if (message.role === 'user') {
      sawUserMessage = true;
    }
  }

  return flagged;
};

/**
 * #201 phase 2 — OpenAI prompt caching is automatic for prefixes over ~1k tokens, but requests
 * only hit the same cache when they land on the same machine. `prompt_cache_key` routes requests
 * that share a prefix together. The key is derived from the model and the system prompt (which
 * the agent keeps byte-stable within a run), so every iteration of a run shares one key.
 * Returns undefined when the body has no system message.
 */
export const computeOpenAiPromptCacheKey = (body: Record<string, unknown>): string | undefined => {
  const messages = Array.isArray(body.messages) ? body.messages as Array<{ role?: unknown; content?: unknown }> : [];
  const system = messages.find((message) => message.role === 'system');
  if (!system || typeof system.content !== 'string' || !system.content.trim()) return undefined;
  const digest = createHash('sha256').update(String(body.model ?? '')).update('\0').update(system.content).digest('hex');
  return `appendo-${digest.slice(0, 32)}`;
};

export const isOfficialOpenAiBaseUrl = (baseUrl: string): boolean => /^https:\/\/api\.openai\.com(\/|$)/i.test(baseUrl.trim());
