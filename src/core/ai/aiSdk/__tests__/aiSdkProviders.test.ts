import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAiSdkProvider } from '../aiSdkProviders';
import type { AiProviderKind } from '../../../../shared/api/contracts/ai/types';
import type { ProviderRuntimeConfig } from '../../providers/providerUtils';

/**
 * #31 Phase 1 — the request each provider sends through the AI SDK (URL, auth, body), checked
 * against a mocked fetch. Only OpenAI could be checked live on the dev box; these pin the rest.
 */
type Captured = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

const capture = async (kind: AiProviderKind, config: Partial<ProviderRuntimeConfig>): Promise<Captured> => {
  let captured: Captured | undefined;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    captured = {
      url: String(input instanceof Request ? input.url : input),
      headers: Object.fromEntries([...headers.entries()]),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    };
    return new Response(JSON.stringify({ error: { message: 'stop here' } }), { status: 400, headers: { 'content-type': 'application/json' } });
  }));
  const provider = createAiSdkProvider(kind, { displayName: 'test', modelId: 'm', apiKey: 'k', ...config });
  await provider.chatWithTools!(
    [{ role: 'user', content: 'hello' }],
    [{ name: 'lookup', description: 'Look up', parameters: { type: 'object', properties: { q: { type: 'string' } } } }],
    'System prompt.',
  ).catch(() => undefined);
  if (!captured) throw new Error('no request sent');
  return captured;
};

describe('#31 AI SDK providers — request shape', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('OpenAI: Responses API, not stored, encrypted reasoning, prompt cache key', async () => {
    const request = await capture('openai', { modelId: 'gpt-5.4', requestParams: { reasoning: { effort: 'low' } } });
    expect(request.url).toBe('https://api.openai.com/v1/responses');
    expect(request.headers.authorization).toBe('Bearer k');
    expect(request.body).toMatchObject({
      model: 'gpt-5.4',
      store: false,
      include: ['reasoning.encrypted_content'],
      reasoning: { effort: 'low' },
    });
    expect(String(request.body.prompt_cache_key)).toMatch(/^appendo-/);
  });

  it('OpenAI non-reasoning model: no encrypted reasoning, which it would reject', async () => {
    for (const modelId of ['gpt-4o-mini', 'gpt-4.1', 'gpt-5-chat-latest']) {
      const request = await capture('openai', { modelId });
      expect(request.url).toBe('https://api.openai.com/v1/responses');
      expect(request.body.store).toBe(false);
      expect(request.body).not.toHaveProperty('include');
    }
  });

  it('OpenAI with a custom base URL: Chat Completions', async () => {
    const request = await capture('openai', { baseUrl: 'https://proxy.example.com/v1' });
    expect(request.url).toBe('https://proxy.example.com/v1/chat/completions');
  });

  it('Azure OpenAI: deployment URL, api-key header, api-version', async () => {
    const request = await capture('azure-openai', {
      baseUrl: 'https://res.openai.azure.com/',
      deploymentName: 'dep1',
      apiVersion: '2024-10-21',
    });
    expect(request.url).toBe('https://res.openai.azure.com/openai/deployments/dep1/chat/completions?api-version=2024-10-21');
    expect(request.headers['api-key']).toBe('k');
  });

  it('Anthropic: Messages API, token cap, cache breakpoints on system and the last message', async () => {
    const request = await capture('anthropic', { modelId: 'claude-x', requestParams: { thinking: { type: 'enabled', budget_tokens: 2048 } } });
    expect(request.url).toBe('https://api.anthropic.com/v1/messages');
    expect(request.headers['x-api-key']).toBe('k');
    expect(request.body).toMatchObject({ model: 'claude-x', thinking: { type: 'enabled', budget_tokens: 2048 } });
    expect(Number(request.body.max_tokens)).toBeGreaterThanOrEqual(8192);
    expect(request.body.system).toEqual([{ type: 'text', text: 'System prompt.', cache_control: { type: 'ephemeral' } }]);
    expect(JSON.stringify(request.body.messages)).toContain('"cache_control":{"type":"ephemeral"}');
  });

  it('Gemini: generateContent with the API key header and thinking config', async () => {
    const request = await capture('google-gemini', { modelId: 'gemini-x', requestParams: { thinkingConfig: { thinkingBudget: 512 } } });
    expect(request.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
    expect(request.headers['x-goog-api-key']).toBe('k');
    expect(request.body).toMatchObject({ generationConfig: { thinkingConfig: { thinkingBudget: 512 } } });
  });

  it('OpenRouter: params sent as written, fastest host, Anthropic cache parts', async () => {
    const request = await capture('openrouter', {
      baseUrl: 'https://openrouter.ai/api/v1',
      modelId: 'anthropic/claude-x',
      requestParams: { transforms: ['middle-out'] },
    });
    expect(request.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(request.body).toMatchObject({ transforms: ['middle-out'], provider: { sort: 'throughput' } });
    const system = (request.body.messages as Array<{ role: string; content: unknown }>).find((message) => message.role === 'system');
    expect(system?.content).toEqual([{ type: 'text', text: 'System prompt.', cache_control: { type: 'ephemeral' } }]);
  });

  it('Ollama: native /api/chat with options', async () => {
    const request = await capture('ollama', { baseUrl: 'http://box:11434', modelId: 'qwen3', requestParams: { options: { num_ctx: 32768 } } });
    expect(request.url).toBe('http://box:11434/api/chat');
    expect(request.body).toMatchObject({ model: 'qwen3', options: { num_ctx: 32768 } });
  });
});

describe('#31 AI SDK providers — embeddings through embedMany', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const embedRequest = async (kind: AiProviderKind, config: Partial<ProviderRuntimeConfig>, reply: unknown) => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input instanceof Request ? input.url : input), body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const provider = createAiSdkProvider(kind, { displayName: 'test', modelId: 'emb', apiKey: 'k', ...config });
    const vectors = await provider.embedTexts!(['a', 'b']);
    return { calls, vectors };
  };

  // The SDK keeps the response row order (OpenAI returns rows in input order).
  it('OpenAI: /embeddings', async () => {
    const { calls, vectors } = await embedRequest('openai', {}, {
      data: [{ index: 0, embedding: [1] }, { index: 1, embedding: [2] }],
      usage: { prompt_tokens: 2 },
    });
    expect(calls[0]).toMatchObject({ url: 'https://api.openai.com/v1/embeddings', body: { model: 'emb', input: ['a', 'b'] } });
    expect(vectors).toEqual([[1], [2]]);
  });

  it('Ollama: native /api/embed', async () => {
    const { calls, vectors } = await embedRequest('ollama', { baseUrl: 'http://box:11434' }, { model: 'emb', embeddings: [[1], [2]], total_duration: 1, load_duration: 1, prompt_eval_count: 2 });
    expect(calls[0]).toMatchObject({ url: 'http://box:11434/api/embed', body: { model: 'emb', input: ['a', 'b'] } });
    expect(vectors).toEqual([[1], [2]]);
  });

  it('Gemini: batchEmbedContents (the old provider had no embeddings)', async () => {
    const { calls, vectors } = await embedRequest('google-gemini', {}, { embeddings: [{ values: [1] }, { values: [2] }] });
    expect(calls[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/emb:batchEmbedContents');
    expect(vectors).toEqual([[1], [2]]);
  });

  it('Anthropic has no embeddings', () => {
    expect(createAiSdkProvider('anthropic', { displayName: 'test', modelId: 'm', apiKey: 'k' }).embedTexts).toBeUndefined();
  });
});
