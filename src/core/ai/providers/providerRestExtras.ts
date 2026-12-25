import type { AiRemoteModelSummary } from '../../../shared/api/contracts/ai/types';
import type { ChatMessage, IAiProvider } from '../IAiProvider';
import {
  buildImageGenerationPrompt,
  formatGeneratedImageContent,
  type OpenAiImagesGenerationsPayload,
} from './openAiModelRouting';
import { checkAiBudget, type AiUsageTarget } from '../usage/aiUsageMeter';
import { IMAGE_USAGE_KIND, recordImageUsage } from '../usage/imageUsage';
import { fetchWithTimeout, readResponseError, type ProviderRuntimeConfig } from './providerUtils';

/**
 * #31 Phase 1 — the provider calls the AI SDK does not cover: model listing (`GET /models`),
 * connection checks that do not spend tokens, and OpenAI image models answering in chat (until
 * Phase 8 makes image generation a tool). Chat, tools and embeddings run through `../aiSdk/`.
 */

const OPENAI_API_BASE_URL = 'https://api.openai.com/v1';
const OLLAMA_BASE_URL = 'http://localhost:11434';

const openAiBaseUrl = (config: ProviderRuntimeConfig) => (config.baseUrl?.trim() || OPENAI_API_BASE_URL).replace(/\/$/, '');

const openAiHeaders = (config: ProviderRuntimeConfig): Record<string, string> => ({
  Authorization: `Bearer ${config.apiKey?.trim()}`,
  'Content-Type': 'application/json',
  ...(config.organizationId?.trim() ? { 'OpenAI-Organization': config.organizationId.trim() } : {}),
});

const getOk = async (url: string, headers: Record<string, string>, timeoutMs: number): Promise<Response> => {
  const response = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);
  if (!response.ok) throw new Error(await readResponseError(response));
  return response;
};

/** `GET /models` on OpenAI or an OpenAI-compatible endpoint (OpenRouter adds pricing and context). */
export const listOpenAiModels = async (config: ProviderRuntimeConfig): Promise<AiRemoteModelSummary[]> => {
  const response = await getOk(`${openAiBaseUrl(config)}/models`, openAiHeaders(config), config.timeoutMs ?? 30_000);
  const data = await response.json() as { data?: unknown };
  const list = Array.isArray(data.data) ? data.data : [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => {
      const pricing = item.pricing && typeof item.pricing === 'object'
        ? item.pricing as Record<string, unknown>
        : undefined;
      return {
        id: String(item.id ?? '').trim(),
        name: typeof item.name === 'string' ? item.name : undefined,
        description: typeof item.description === 'string' ? item.description : undefined,
        contextLength: typeof item.context_length === 'number' ? item.context_length : undefined,
        pricingPrompt: typeof pricing?.prompt === 'string' ? pricing.prompt : undefined,
        pricingCompletion: typeof pricing?.completion === 'string' ? pricing.completion : undefined,
      } satisfies AiRemoteModelSummary;
    })
    .filter((item) => item.id.length > 0);
};

/** Checks the key and endpoint with `GET /models` (no tokens spent). */
export const checkOpenAiConnection = async (config: ProviderRuntimeConfig): Promise<string> => {
  await getOk(`${openAiBaseUrl(config)}/models`, openAiHeaders(config), config.timeoutMs ?? 60_000);
  return 'Connection successful.';
};

/** Checks that the Ollama server answers (`GET /api/tags`). */
export const checkOllamaConnection = async (config: ProviderRuntimeConfig): Promise<string> => {
  const baseUrl = (config.baseUrl?.trim() || OLLAMA_BASE_URL).replace(/\/$/, '');
  await getOk(`${baseUrl}/api/tags`, {}, config.timeoutMs ?? 120_000);
  return 'Connection successful.';
};

/** An OpenAI image model (gpt-image-*, dall-e-*) answering a chat turn with one image. */
export const createOpenAiImageChatProvider = (config: ProviderRuntimeConfig, usageTarget: AiUsageTarget): IAiProvider => {
  const generate = async (messages: ChatMessage[], systemContext?: string): Promise<string> => {
    await checkAiBudget(usageTarget, IMAGE_USAGE_KIND);
    const response = await fetchWithTimeout(
      `${openAiBaseUrl(config)}/images/generations`,
      {
        method: 'POST',
        headers: openAiHeaders(config),
        body: JSON.stringify({
          model: config.modelId,
          prompt: buildImageGenerationPrompt(messages, systemContext),
          n: 1,
          size: '1024x1024',
        }),
      },
      config.timeoutMs ?? 120_000,
    );
    if (!response.ok) throw new Error(await readResponseError(response));
    const data = await response.json() as OpenAiImagesGenerationsPayload;
    recordImageUsage(usageTarget, data);
    const image = data.data?.[0];
    if (!image) throw new Error('Image generation returned no image data.');
    return formatGeneratedImageContent(image);
  };
  return {
    getProviderName: () => config.displayName,
    chat: generate,
    streamChat: async (messages, systemContext, onDelta) => {
      const text = await generate(messages, systemContext);
      onDelta(text);
      return text;
    },
    testConnection: () => checkOpenAiConnection(config),
    listRemoteModels: () => listOpenAiModels(config),
  };
};
