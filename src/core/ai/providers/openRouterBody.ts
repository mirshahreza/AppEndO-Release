type OpenAiBodyMessage = {
  role: string;
  content?: unknown;
  [key: string]: unknown;
};

const EPHEMERAL_CACHE = { type: 'ephemeral' as const };

const toCachedTextParts = (content: unknown): unknown => {
  if (typeof content !== 'string' || !content.trim()) return content;
  return [{ type: 'text', text: content, cache_control: EPHEMERAL_CACHE }];
};

export const isOpenRouterBaseUrl = (baseUrl: string): boolean => baseUrl.includes('openrouter.ai');

/**
 * OpenRouter request body touches (no-op for other endpoints): pick the fastest upstream host,
 * and give Anthropic models explicit cache_control parts. Used by the AI SDK adapter's fetch too.
 */
export const finalizeOpenRouterBody = (
  body: Record<string, unknown>,
  baseUrl: string,
  modelId: string,
): Record<string, unknown> => {
  if (!isOpenRouterBaseUrl(baseUrl)) {
    return body;
  }

  const finalized = { ...body };

  // Same model, fastest upstream host. Operator requestParams still win: they are already in the
  // body, so an explicit `provider` key is present and respected.
  if (!('provider' in finalized)) {
    finalized.provider = { sort: 'throughput' };
  }

  // Anthropic models need explicit cache_control (OpenAI-family caching is automatic).
  // Marking the system message and the last plain user message caches the whole prefix —
  // tool definitions, system prompt, and history before the current turn.
  if (/anthropic|claude/i.test(modelId) && Array.isArray(finalized.messages)) {
    const messages = (finalized.messages as OpenAiBodyMessage[]).map((message) => ({ ...message }));
    const systemMessage = messages.find((message) => message.role === 'system');
    if (systemMessage) {
      systemMessage.content = toCachedTextParts(systemMessage.content);
    }
    const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
    if (lastUserMessage) {
      lastUserMessage.content = toCachedTextParts(lastUserMessage.content);
    }
    finalized.messages = messages;
  }

  return finalized;
};
