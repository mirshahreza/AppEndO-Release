import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkOllamaConnection, createOpenAiImageChatProvider, listOpenAiModels } from '../providerRestExtras';
import { finalizeOpenRouterBody } from '../openRouterBody';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('#31 provider REST extras', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses OpenRouter-style /models entries, including pricing and context length', async () => {
    const fetchMock = vi.fn(async (_url: string) => json({
      data: [
        { id: 'anthropic/claude-x', name: 'Claude X', context_length: 200000, pricing: { prompt: '0.000003', completion: '0.000015' } },
        { id: '  ' },
        { id: 'gpt-x' },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);

    const models = await listOpenAiModels({ displayName: 'OR', modelId: 'm', apiKey: 'k', baseUrl: 'https://openrouter.ai/api/v1/' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/models');
    expect(models).toEqual([
      { id: 'anthropic/claude-x', name: 'Claude X', description: undefined, contextLength: 200000, pricingPrompt: '0.000003', pricingCompletion: '0.000015' },
      { id: 'gpt-x', name: undefined, description: undefined, contextLength: undefined, pricingPrompt: undefined, pricingCompletion: undefined },
    ]);
  });

  it('throws the API error message when listing fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: { message: 'Invalid API key' } }, 401)));
    await expect(listOpenAiModels({ displayName: 'x', modelId: 'm', apiKey: 'bad' })).rejects.toThrow('Invalid API key');
  });

  it('checks Ollama with GET /api/tags', async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ models: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(checkOllamaConnection({ displayName: 'o', modelId: 'm' })).resolves.toBe('Connection successful.');
    expect(fetchMock.mock.calls[0]![0]).toBe('http://localhost:11434/api/tags');
  });

  it('answers a chat turn of an image model with one generated image', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'gpt-image-1', n: 1 });
      return json({ data: [{ b64_json: 'AAAA' }] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const provider = createOpenAiImageChatProvider({ displayName: 'img', modelId: 'gpt-image-1', apiKey: 'k' }, { modelId: 'image', provider: 'openai' });
    const text = await provider.chat([{ role: 'user', content: 'a red cube' }]);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.openai.com/v1/images/generations');
    expect(text).toContain('data:image/png;base64,AAAA');
    expect(provider.chatWithTools).toBeUndefined();
  });

  it('leaves non-OpenRouter bodies untouched', () => {
    const body = { model: 'm', messages: [{ role: 'system', content: 's' }] };
    expect(finalizeOpenRouterBody(body, 'http://localhost:1234/v1', 'claude-x')).toBe(body);
  });
});
