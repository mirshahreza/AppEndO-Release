import { describe, expect, it } from 'vitest';
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';
import { createAiSdkChat, toModelMessages } from '../aiSdkChat';
import {
  mapAnthropicRequestParams,
  mapCompatibleRequestParams,
  mapGoogleRequestParams,
  mapOllamaRequestParams,
  mapOpenAiRequestParams,
} from '../requestParamsToAiSdk';
import type { ChatWithToolsMessage } from '../../IAiProvider';

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

const reasoningMeta = { openai: { itemId: 'rs_1', reasoningEncryptedContent: 'enc' } };

const toolTurnModel = () => new MockLanguageModelV4({
  doGenerate: {
    content: [
      { type: 'reasoning', text: 'look it up', providerMetadata: reasoningMeta },
      { type: 'text', text: 'Checking.' },
      { type: 'tool-call', toolCallId: 'call_1', toolName: 'read_file', input: '{"path":"a.ts"}' },
    ],
    finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
    usage,
    warnings: [],
  },
});

const tools = [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } }];

describe('#31 AI SDK chat adapter', () => {
  it('returns tool calls without running them, and the whole assistant turn tagged with the provider', async () => {
    const model = toolTurnModel();
    const chat = createAiSdkChat({ model, turnTag: 'openai.responses' });
    const result = await chat.chatWithTools([{ role: 'user', content: 'read a.ts' }], tools, 'You are EndO.');

    expect(result.text).toBe('Checking.');
    expect(result.toolCalls).toEqual([{ id: 'call_1', name: 'read_file', args: { path: 'a.ts' } }]);
    expect(result.providerContent?.provider).toBe('openai.responses');
    const parts = result.providerContent?.parts as Array<{ type: string; providerOptions?: unknown }>;
    expect(parts.map((part) => part.type)).toEqual(['reasoning', 'text', 'tool-call']);
    expect(parts[0]!.providerOptions).toEqual(reasoningMeta);
    // One model step only: the orchestrator runs the tool, not the SDK.
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doGenerateCalls[0]!.tools?.map((tool) => tool.name)).toEqual(['read_file']);
  });

  it('sends the stored turn back only to the provider that made it', () => {
    const storedParts = [
      { type: 'reasoning', text: 'r', providerOptions: reasoningMeta },
      { type: 'text', text: 'Checking.' },
      { type: 'tool-call', toolCallId: 'call_1', toolName: 'read_file', input: { path: 'a.ts' }, providerOptions: { google: { thoughtSignature: 'sig' } } },
    ];
    const history: ChatWithToolsMessage[] = [
      { role: 'system', content: 'ignored here' },
      { role: 'user', content: 'read a.ts' },
      {
        role: 'assistant',
        content: 'Checking.',
        toolCalls: [{ id: 'call_1', name: 'read_file', args: { path: 'a.ts' } }],
        providerContent: { provider: 'openai.responses', parts: storedParts },
      },
      { role: 'tool', toolCallId: 'call_1', content: 'export const a = 1;' },
    ];

    expect(toModelMessages(history, 'openai.responses')).toEqual([
      { role: 'user', content: 'read a.ts' },
      { role: 'assistant', content: storedParts },
      {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId: 'call_1', toolName: 'read_file', output: { type: 'text', value: 'export const a = 1;' } }],
      },
    ]);

    const other = toModelMessages(history, 'anthropic');
    expect(other[1]).toEqual({
      role: 'assistant',
      content: [
        { type: 'text', text: 'Checking.' },
        { type: 'tool-call', toolCallId: 'call_1', toolName: 'read_file', input: { path: 'a.ts' } },
      ],
    });
  });

  it('drops stored tool calls the history no longer has, and rebuilds the turn when one is missing', () => {
    const stored = {
      provider: 'google',
      parts: [
        { type: 'tool-call', toolCallId: 'a', toolName: 't', input: {} },
        { type: 'tool-call', toolCallId: 'b', toolName: 't', input: {} },
      ],
    };
    const kept = toModelMessages([
      { role: 'assistant', content: '', toolCalls: [{ id: 'a', name: 't', args: {} }], providerContent: stored },
    ], 'google');
    expect(kept[0]).toEqual({ role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'a', toolName: 't', input: {} }] });

    const rebuilt = toModelMessages([
      { role: 'assistant', content: '', toolCalls: [{ id: 'c', name: 't', args: { x: 1 } }], providerContent: stored },
    ], 'google');
    expect(rebuilt[0]).toEqual({ role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'c', toolName: 't', input: { x: 1 } }] });
  });

  it('marks the system prompt and recent messages as cache breakpoints when the provider asks', async () => {
    const cache = { providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } }, maxMessageBreakpoints: 1 };
    const messages = toModelMessages([
      { role: 'user', content: 'first' },
      { role: 'assistant', content: 'reply' },
      { role: 'user', content: 'second' },
    ], 'anthropic', cache);
    expect(messages.filter((message) => 'providerOptions' in message)).toHaveLength(1);

    const model = new MockLanguageModelV4({
      doGenerate: { content: [{ type: 'text', text: 'ok' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] },
    });
    await createAiSdkChat({ model, turnTag: 'anthropic', cache }).chat([{ role: 'user', content: 'hi' }], 'System.');
    expect(model.doGenerateCalls[0]!.prompt[0]).toMatchObject({
      role: 'system',
      content: 'System.',
      providerOptions: cache.providerOptions,
    });
  });

  it('streams text deltas and still returns the tool calls', async () => {
    const model = new MockLanguageModelV4({
      doStream: {
        stream: convertArrayToReadableStream([
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 't1' },
          { type: 'text-delta', id: 't1', delta: 'Hel' },
          { type: 'text-delta', id: 't1', delta: 'lo' },
          { type: 'text-end', id: 't1' },
          { type: 'tool-call', toolCallId: 'call_2', toolName: 'read_file', input: '{"path":"b.ts"}' },
          { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
        ]),
      },
    });
    const deltas: string[] = [];
    const chat = createAiSdkChat({ model, turnTag: 'openai.responses' });
    const result = await chat.chatWithToolsStream([{ role: 'user', content: 'hi' }], tools, undefined, (delta) => deltas.push(delta));

    expect(deltas.join('')).toBe('Hello');
    expect(result.text).toBe('Hello');
    expect(result.toolCalls).toEqual([{ id: 'call_2', name: 'read_file', args: { path: 'b.ts' } }]);
  });

  it('rethrows a model error from the stream', async () => {
    const model = new MockLanguageModelV4({
      doStream: {
        stream: convertArrayToReadableStream([
          { type: 'stream-start', warnings: [] },
          { type: 'error', error: new Error('quota exceeded') },
        ]),
      },
    });
    const chat = createAiSdkChat({ model, turnTag: 'openai.responses' });
    await expect(chat.streamChat([{ role: 'user', content: 'hi' }], undefined, () => undefined)).rejects.toThrow('quota exceeded');
  });

  it('passes system text, settings and provider options to the model', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: { content: [{ type: 'text', text: 'ok' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] },
    });
    const chat = createAiSdkChat({
      model,
      turnTag: 'openai.responses',
      settings: { maxOutputTokens: 300 },
      providerOptions: ({ system }) => ({ openai: { promptCacheKey: `key-${system}` } }),
    });
    await expect(chat.chat([{ role: 'system', content: 'B' }, { role: 'user', content: 'hi' }], 'A')).resolves.toBe('ok');

    const call = model.doGenerateCalls[0]!;
    expect(call.maxOutputTokens).toBe(300);
    expect(call.prompt[0]).toEqual({ role: 'system', content: 'A\n\nB' });
    expect(call.providerOptions).toEqual({ openai: { promptCacheKey: 'key-A\n\nB' } });
  });
});

describe('#31 requestParams → AI SDK', () => {
  it('maps OpenAI body keys to call settings and provider options', () => {
    expect(mapOpenAiRequestParams({
      temperature: 0.2,
      max_completion_tokens: 900,
      stop: '###',
      reasoning: { effort: 'high', summary: 'auto' },
      text: { verbosity: 'low' },
      service_tier: 'flex',
      logit_bias: { 1: 2 },
    })).toEqual({
      settings: { temperature: 0.2, maxOutputTokens: 900, stopSequences: ['###'] },
      providerOptions: { reasoningEffort: 'high', reasoningSummary: 'auto', textVerbosity: 'low', serviceTier: 'flex' },
      ignored: ['logit_bias'],
    });
  });

  it('maps nothing when there are no params', () => {
    expect(mapOpenAiRequestParams(undefined)).toEqual({ settings: {}, providerOptions: {}, ignored: [] });
  });

  it('sends OpenAI-compatible params as written, apart from the common settings', () => {
    expect(mapCompatibleRequestParams({ temperature: 0.1, provider: { order: ['x'] }, top_k: 20 })).toEqual({
      settings: { temperature: 0.1, topK: 20 },
      providerOptions: { provider: { order: ['x'] } },
      ignored: [],
    });
  });

  it('maps Anthropic thinking and token cap', () => {
    expect(mapAnthropicRequestParams({ max_tokens: 16000, thinking: { type: 'enabled', budget_tokens: 4000 }, stop_sequences: ['END'] })).toEqual({
      settings: { maxOutputTokens: 16000, stopSequences: ['END'] },
      providerOptions: { thinking: { type: 'enabled', budgetTokens: 4000 } },
      ignored: [],
    });
  });

  it('maps Gemini generation config names', () => {
    expect(mapGoogleRequestParams({ temperature: 0.4, maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 1024 }, candidateCount: 2 })).toEqual({
      settings: { temperature: 0.4, maxOutputTokens: 2048 },
      providerOptions: { thinkingConfig: { thinkingBudget: 1024 } },
      ignored: ['candidateCount'],
    });
  });

  it('keeps Ollama native options', () => {
    expect(mapOllamaRequestParams({ options: { num_ctx: 32768 }, think: true, keep_alive: '5m' })).toEqual({
      settings: {},
      providerOptions: { options: { num_ctx: 32768 }, think: true },
      ignored: ['keep_alive'],
    });
  });

  it('#31 sends a user turn with media as text, image and file parts', () => {
    const image = new Uint8Array([1, 2]);
    const pdf = new Uint8Array([3]);
    const messages = toModelMessages([{
      role: 'user',
      content: 'what is in these?',
      media: [
        { kind: 'image', mediaType: 'image/png', name: 'a.png', data: image },
        { kind: 'file', mediaType: 'application/pdf', name: 'b.pdf', data: pdf },
      ],
    }], 'tag');
    expect(messages).toEqual([{
      role: 'user',
      content: [
        { type: 'text', text: 'what is in these?' },
        { type: 'image', image, mediaType: 'image/png' },
        { type: 'file', data: pdf, mediaType: 'application/pdf', filename: 'b.pdf' },
      ],
    }]);
  });
});
