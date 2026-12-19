import type { AiSdkCallSettings } from './aiSdkChat';

/**
 * #31 Phase 1 — Settings → AI Models keeps `requestParams` as each provider's own API body
 * overrides, written the way that provider documents them (snake_case for OpenAI, Azure,
 * Anthropic, Ollama and OpenAI-compatible; the `@google/genai` config names for Gemini). The AI SDK
 * takes common settings as call options and the rest as `providerOptions.<provider>`. These map
 * one to the other, so existing model entries keep working unchanged.
 */
export type MappedRequestParams = {
  settings: AiSdkCallSettings;
  /** Options for `providerOptions.<provider>`. */
  providerOptions: Record<string, unknown>;
  /** Keys with no AI SDK equivalent; logged, not sent. */
  ignored: string[];
};

type Params = Record<string, unknown> | undefined;

const SETTING_KEYS: Record<string, keyof AiSdkCallSettings> = {
  temperature: 'temperature',
  top_p: 'topP',
  topP: 'topP',
  top_k: 'topK',
  topK: 'topK',
  max_tokens: 'maxOutputTokens',
  max_completion_tokens: 'maxOutputTokens',
  max_output_tokens: 'maxOutputTokens',
  maxOutputTokens: 'maxOutputTokens',
  num_predict: 'maxOutputTokens',
  seed: 'seed',
  presence_penalty: 'presencePenalty',
  presencePenalty: 'presencePenalty',
  frequency_penalty: 'frequencyPenalty',
  frequencyPenalty: 'frequencyPenalty',
};

const STOP_KEYS = new Set(['stop', 'stop_sequences', 'stopSequences']);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

/**
 * Takes the common settings out of `params`; `rest` gets every other key. Returns true when the
 * key was a common setting.
 */
const takeSetting = (settings: AiSdkCallSettings, key: string, value: unknown): boolean => {
  const setting = SETTING_KEYS[key];
  if (setting && typeof value === 'number') {
    settings[setting] = value as never;
    return true;
  }
  if (STOP_KEYS.has(key)) {
    const stops = (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string');
    if (stops.length > 0) settings.stopSequences = stops;
    return true;
  }
  return false;
};

const mapWith = (
  params: Params,
  mapOption: (key: string, value: unknown, providerOptions: Record<string, unknown>) => boolean,
): MappedRequestParams => {
  const settings: AiSdkCallSettings = {};
  const providerOptions: Record<string, unknown> = {};
  const ignored: string[] = [];
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (takeSetting(settings, key, value)) return;
    if (mapOption(key, value, providerOptions)) return;
    ignored.push(key);
  });
  return { settings, providerOptions, ignored };
};

/** Body keys of OpenAI's APIs that the AI SDK exposes as `providerOptions.openai`. */
const OPENAI_OPTION_KEYS: Record<string, string> = {
  reasoning_effort: 'reasoningEffort',
  service_tier: 'serviceTier',
  parallel_tool_calls: 'parallelToolCalls',
  prompt_cache_key: 'promptCacheKey',
  prompt_cache_retention: 'promptCacheRetention',
  safety_identifier: 'safetyIdentifier',
  user: 'user',
  metadata: 'metadata',
  truncation: 'truncation',
  max_tool_calls: 'maxToolCalls',
};

/** OpenAI and Azure OpenAI. */
export const mapOpenAiRequestParams = (params: Params): MappedRequestParams => mapWith(params, (key, value, options) => {
  // Responses API shape: { reasoning: { effort, summary } } and { text: { verbosity } }.
  if (key === 'reasoning' && isRecord(value)) {
    if (typeof value.effort === 'string') options.reasoningEffort = value.effort;
    if (typeof value.summary === 'string') options.reasoningSummary = value.summary;
    return true;
  }
  if (key === 'text' && isRecord(value) && typeof value.verbosity === 'string') {
    options.textVerbosity = value.verbosity;
    return true;
  }
  if (key === 'verbosity' && typeof value === 'string') {
    options.textVerbosity = value;
    return true;
  }
  const option = OPENAI_OPTION_KEYS[key];
  if (!option) return false;
  options[option] = value;
  return true;
});

/**
 * OpenAI-compatible endpoints (OpenRouter, vLLM, LM Studio, ...): every key that is not a common
 * setting is sent as written; `@ai-sdk/openai-compatible` copies unknown provider options into
 * the request body.
 */
export const mapCompatibleRequestParams = (params: Params): MappedRequestParams => mapWith(params, (key, value, options) => {
  options[key] = value;
  return true;
});

/** Anthropic Messages API. */
export const mapAnthropicRequestParams = (params: Params): MappedRequestParams => mapWith(params, (key, value, options) => {
  if (key === 'thinking' && isRecord(value)) {
    options.thinking = {
      type: value.type,
      ...(typeof value.budget_tokens === 'number' ? { budgetTokens: value.budget_tokens } : {}),
    };
    return true;
  }
  return false;
});

/** Gemini: `@google/genai` generation config names. */
const GOOGLE_OPTION_KEYS = new Set([
  'thinkingConfig',
  'safetySettings',
  'responseModalities',
  'mediaResolution',
  'cachedContent',
  'labels',
  'audioTimestamp',
  'imageConfig',
]);

export const mapGoogleRequestParams = (params: Params): MappedRequestParams => mapWith(params, (key, value, options) => {
  if (!GOOGLE_OPTION_KEYS.has(key)) return false;
  options[key] = value;
  return true;
});

/** Ollama native `/api/chat`: `options` (num_ctx, ...) and `think`. */
export const mapOllamaRequestParams = (params: Params): MappedRequestParams => mapWith(params, (key, value, options) => {
  if (key === 'options' && isRecord(value)) {
    options.options = value;
    return true;
  }
  if (key === 'think' && typeof value === 'boolean') {
    options.think = value;
    return true;
  }
  return false;
});
