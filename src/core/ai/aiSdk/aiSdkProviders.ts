import { createAnthropic } from '@ai-sdk/anthropic';
import { createAzure } from '@ai-sdk/azure';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOllama } from 'ollama-ai-provider-v2';
import type { AiProviderKind } from '../../../shared/api/contracts/ai/types';
import { logger } from '../../logging/Logger';
import type { IAiProvider } from '../IAiProvider';
import { isOpenAiReasoningModel, requiresOpenAiImagesApi } from '../providers/openAiModelRouting';
import { finalizeOpenRouterBody } from '../providers/openRouterBody';
import {
  checkOllamaConnection,
  checkOpenAiConnection,
  createOpenAiImageChatProvider,
  listOpenAiModels,
} from '../providers/providerRestExtras';
import { computeOpenAiPromptCacheKey, isOfficialOpenAiBaseUrl } from '../providers/promptCacheBreakpoints';
import type { ProviderRuntimeConfig } from '../providers/providerUtils';
import { createAiSdkChat, type AiSdkChatOptions } from './aiSdkChat';
import { createAiSdkEmbedder, type AiSdkEmbeddingModel } from './aiSdkEmbeddings';
import { meterLanguageModel } from './aiSdkUsageMeter';
import type { AiUsageTarget } from '../usage/aiUsageMeter';
import {
  mapAnthropicRequestParams,
  mapCompatibleRequestParams,
  mapGoogleRequestParams,
  mapOllamaRequestParams,
  mapOpenAiRequestParams,
  type MappedRequestParams,
} from './requestParamsToAiSdk';

/**
 * #31 Phase 1 — `providerFactory` builds every chat model through the AI SDK, from the same
 * Settings → AI Models entries as before (provider keys, base URLs, deployments, requestParams).
 *
 * - OpenAI (api.openai.com): Responses API, `store: false`, encrypted reasoning carried across
 *   tool steps. A custom OpenAI base URL (a proxy) uses Chat Completions.
 * - Azure OpenAI: deployment URLs, Chat Completions.
 * - Anthropic: Messages API with cache breakpoints on the system prompt and recent messages;
 *   thinking blocks and their signatures are carried across tool steps.
 * - Google Gemini: tool calls keep their thought signatures, and assistant tool turns are sent
 *   back whole (the old provider dropped them).
 * - OpenAI-compatible / OpenRouter: Chat Completions; requestParams are sent as written.
 * - Ollama: native `/api/chat` (`num_ctx` and the other `options` still apply).
 *
 * Embeddings use `embedMany` (all but Anthropic, which has no embeddings API). Model listing,
 * token-free connection checks and OpenAI image models are in `../providers/providerRestExtras`.
 */

const DEFAULT_TIMEOUT_MS = 60_000;
/** Tool-calling steps carry whole files in their arguments (p-63 F-2). */
const TOOL_CALL_TIMEOUT_MS = 300_000;
const OPENAI_API_BASE_URL = 'https://api.openai.com/v1';
const ANTHROPIC_API_BASE_URL = 'https://api.anthropic.com';
const OLLAMA_BASE_URL = 'http://localhost:11434';
/** Anthropic allows 4 cache breakpoints per request; 1 is spent on the system prompt. */
const ANTHROPIC_MESSAGE_CACHE_BREAKPOINTS = 3;
/** p-63 F-1 — draft tool calls carry whole files; Anthropic requires an explicit output cap. */
const ANTHROPIC_DEFAULT_MAX_OUTPUT_TOKENS = 8_192;

const trimSlash = (value: string) => value.trim().replace(/\/$/, '');

const warnIgnored = (config: ProviderRuntimeConfig, mapped: MappedRequestParams) => {
  if (mapped.ignored.length === 0) return;
  logger.warn('AiSdk', 'Request params not supported by the AI SDK; not sent', {
    model: config.displayName,
    ignored: mapped.ignored,
  });
};

const timeouts = (config: ProviderRuntimeConfig, chatDefault = DEFAULT_TIMEOUT_MS) => ({
  timeoutMs: config.timeoutMs ?? chatDefault,
  toolCallTimeoutMs: config.timeoutMs ?? TOOL_CALL_TIMEOUT_MS,
});

type Extras = Pick<IAiProvider, 'testConnection' | 'listRemoteModels'>;

const requireField = (value: string | undefined, message: string): void => {
  if (!value?.trim()) throw new Error(message);
};

/** The runtime config with the provider kind `createAiSdkProvider` was called with. */
type KindedConfig = ProviderRuntimeConfig & { providerKind: AiProviderKind };

/** #31 decision 28 — the Settings entry a call is metered under (a probe without one uses the model id). */
const usageTargetOf = (config: KindedConfig): AiUsageTarget => ({
  modelId: config.usageModelId ?? config.modelId,
  provider: config.providerKind,
});

const assemble = (
  config: KindedConfig,
  extras: Extras,
  options: AiSdkChatOptions,
  embeddingModel?: () => AiSdkEmbeddingModel,
): IAiProvider => {
  const usageTarget = usageTargetOf(config);
  // Every call of this model — chat, stream, structured output, each tool-loop step — is metered.
  const chat = createAiSdkChat({ ...options, model: meterLanguageModel(options.model, usageTarget) });
  // Built on first use: most entries are chat models, and only embeddings entries call this.
  let embed: ((texts: string[]) => Promise<number[][]>) | undefined;
  return {
    getProviderName: () => config.displayName,
    chat: chat.chat,
    streamChat: chat.streamChat,
    chatObject: chat.chatObject,
    chatWithTools: chat.chatWithTools,
    chatWithToolsStream: chat.chatWithToolsStream,
    runToolLoop: chat.runToolLoop,
    // Without a token-free check, a one-word chat call proves the key, endpoint and model.
    testConnection: extras.testConnection ?? (async () => {
      await chat.chat([{ role: 'user', content: 'ping' }]);
      return 'Connection successful.';
    }),
    ...(extras.listRemoteModels ? { listRemoteModels: extras.listRemoteModels } : {}),
    ...(embeddingModel ? {
      embedTexts: (texts: string[]) => {
        embed ??= createAiSdkEmbedder(embeddingModel(), options.timeoutMs, usageTarget);
        return embed(texts);
      },
    } : {}),
  };
};

const openAi = (config: KindedConfig): IAiProvider => {
  requireField(config.apiKey, 'OpenAI provider requires apiKey.');
  if (requiresOpenAiImagesApi(config.modelId)) return createOpenAiImageChatProvider(config, usageTargetOf(config));
  const baseURL = trimSlash(config.baseUrl || OPENAI_API_BASE_URL);
  const official = isOfficialOpenAiBaseUrl(baseURL);
  // Not stored: reasoning carries over turns only as encrypted content, which only reasoning models accept.
  const encryptedReasoning = official && isOpenAiReasoningModel(config.modelId);
  const provider = createOpenAI({
    apiKey: config.apiKey,
    baseURL,
    ...(config.organizationId?.trim() ? { organization: config.organizationId.trim() } : {}),
  });
  const mapped = mapOpenAiRequestParams(config.requestParams);
  warnIgnored(config, mapped);
  return assemble(config, {
    testConnection: () => checkOpenAiConnection(config),
    listRemoteModels: () => listOpenAiModels(config),
  }, {
    model: official ? provider.responses(config.modelId) : provider.chat(config.modelId),
    turnTag: official ? 'openai.responses' : 'openai.chat',
    ...timeouts(config),
    settings: mapped.settings,
    providerOptions: ({ system, hasTools }) => {
      const promptCacheKey = official && hasTools && system && !('promptCacheKey' in mapped.providerOptions)
        ? computeOpenAiPromptCacheKey({ model: config.modelId, messages: [{ role: 'system', content: system }] })
        : undefined;
      return {
        openai: {
          ...(official ? { store: false } : {}),
          ...(encryptedReasoning ? { include: ['reasoning.encrypted_content'] } : {}),
          // AppEndO tool schemas are not written for OpenAI strict mode.
          strictJsonSchema: false,
          ...(promptCacheKey ? { promptCacheKey } : {}),
          ...mapped.providerOptions,
        },
      } as never;
    },
  }, () => provider.embeddingModel(config.modelId));
};

const azureOpenAi = (config: KindedConfig): IAiProvider => {
  requireField(config.apiKey, 'Azure OpenAI provider requires apiKey.');
  requireField(config.baseUrl, 'Azure OpenAI provider requires baseUrl.');
  requireField(config.deploymentName, 'Azure OpenAI provider requires deploymentName.');
  const provider = createAzure({
    apiKey: config.apiKey,
    baseURL: `${trimSlash(config.baseUrl ?? '')}/openai`,
    apiVersion: config.apiVersion?.trim() || '2024-02-15-preview',
    useDeploymentBasedUrls: true,
  });
  const mapped = mapOpenAiRequestParams(config.requestParams);
  warnIgnored(config, mapped);
  const options = { strictJsonSchema: false, ...mapped.providerOptions };
  return assemble(config, {}, {
    model: provider.chat(config.deploymentName ?? config.modelId),
    turnTag: 'azure.chat',
    ...timeouts(config),
    settings: mapped.settings,
    providerOptions: () => ({ openai: options, azure: options }) as never,
  }, () => provider.embeddingModel(config.deploymentName ?? config.modelId));
};

const anthropic = (config: KindedConfig): IAiProvider => {
  requireField(config.apiKey, 'Anthropic provider requires apiKey.');
  const provider = createAnthropic({
    apiKey: config.apiKey,
    baseURL: `${trimSlash(config.baseUrl || ANTHROPIC_API_BASE_URL)}/v1`,
  });
  const mapped = mapAnthropicRequestParams(config.requestParams);
  warnIgnored(config, mapped);
  return assemble(config, {}, {
    model: provider(config.modelId),
    turnTag: 'anthropic',
    ...timeouts(config),
    settings: { maxOutputTokens: ANTHROPIC_DEFAULT_MAX_OUTPUT_TOKENS, ...mapped.settings },
    providerOptions: () => (Object.keys(mapped.providerOptions).length > 0
      ? { anthropic: mapped.providerOptions } as never
      : undefined),
    cache: {
      providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
      maxMessageBreakpoints: ANTHROPIC_MESSAGE_CACHE_BREAKPOINTS,
    },
  });
};

const gemini = (config: KindedConfig): IAiProvider => {
  requireField(config.apiKey, 'Gemini provider requires apiKey.');
  const provider = createGoogleGenerativeAI({
    apiKey: config.apiKey,
    ...(config.baseUrl?.trim() ? { baseURL: trimSlash(config.baseUrl) } : {}),
  });
  const mapped = mapGoogleRequestParams(config.requestParams);
  warnIgnored(config, mapped);
  return assemble(config, {}, {
    model: provider(config.modelId),
    turnTag: 'google',
    ...timeouts(config, TOOL_CALL_TIMEOUT_MS),
    settings: mapped.settings,
    providerOptions: () => (Object.keys(mapped.providerOptions).length > 0
      ? { google: mapped.providerOptions } as never
      : undefined),
  }, () => provider.embeddingModel(config.modelId));
};

/** OpenRouter routing and Anthropic cache parts, applied to the JSON body the SDK sends. */
const openRouterFetch = (config: ProviderRuntimeConfig): typeof fetch => async (input, init) => {
  if (typeof init?.body !== 'string') return fetch(input, init);
  try {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    const finalized = finalizeOpenRouterBody(body, config.baseUrl ?? '', config.modelId);
    return fetch(input, { ...init, body: JSON.stringify(finalized) });
  } catch {
    return fetch(input, init);
  }
};

const COMPATIBLE_OPTIONS_NAME = 'compatible';

const openAiCompatible = (config: KindedConfig): IAiProvider => {
  requireField(config.baseUrl, 'OpenAI-compatible provider requires baseUrl.');
  const provider = createOpenAICompatible({
    name: COMPATIBLE_OPTIONS_NAME,
    baseURL: trimSlash(config.baseUrl ?? ''),
    ...(config.apiKey?.trim() ? { apiKey: config.apiKey.trim() } : {}),
    includeUsage: true,
    fetch: openRouterFetch(config),
  });
  const mapped = mapCompatibleRequestParams(config.requestParams);
  return assemble(config, {
    testConnection: () => checkOpenAiConnection(config),
    listRemoteModels: () => listOpenAiModels(config),
  }, {
    model: provider.chatModel(config.modelId),
    turnTag: 'compatible',
    ...timeouts(config),
    settings: mapped.settings,
    providerOptions: () => ({ [COMPATIBLE_OPTIONS_NAME]: { strictJsonSchema: false, ...mapped.providerOptions } }) as never,
  }, () => provider.embeddingModel(config.modelId));
};

const ollama = (config: KindedConfig): IAiProvider => {

  const provider = createOllama({ baseURL: `${trimSlash(config.baseUrl || OLLAMA_BASE_URL)}/api` });
  const mapped = mapOllamaRequestParams(config.requestParams);
  warnIgnored(config, mapped);
  return assemble(config, { testConnection: () => checkOllamaConnection(config) }, {
    model: provider(config.modelId),
    turnTag: 'ollama',
    timeoutMs: config.timeoutMs ?? 120_000,
    toolCallTimeoutMs: config.timeoutMs ?? TOOL_CALL_TIMEOUT_MS,
    settings: mapped.settings,
    providerOptions: () => (Object.keys(mapped.providerOptions).length > 0
      ? { ollama: mapped.providerOptions } as never
      : undefined),
  }, () => provider.embedding(config.modelId));
};

export const createAiSdkProvider = (kind: AiProviderKind, runtimeConfig: ProviderRuntimeConfig): IAiProvider => {
  const config: KindedConfig = { ...runtimeConfig, providerKind: kind };
  switch (kind) {
    case 'openai':
      return openAi(config);
    case 'azure-openai':
      return azureOpenAi(config);
    case 'anthropic':
      return anthropic(config);
    case 'google-gemini':
      return gemini(config);
    case 'openai-compatible':
    case 'openrouter':
      return openAiCompatible(config);
    case 'ollama':
      return ollama(config);
    default:
      throw new Error(`Unsupported provider "${kind}".`);
  }
};
