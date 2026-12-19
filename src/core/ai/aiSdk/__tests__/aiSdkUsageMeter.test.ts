import { afterEach, describe, expect, it, vi } from 'vitest';
import { convertArrayToReadableStream, MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { createAiSdkChat } from '../aiSdkChat';
import { createAiSdkProvider } from '../aiSdkProviders';
import { createAiSdkEmbedder } from '../aiSdkEmbeddings';
import { meterLanguageModel, toAiCallUsage } from '../aiSdkUsageMeter';
import {
  AiBudgetExceededError,
  isAiBudgetExceededError,
  runWithAiUsageContext,
  setAiUsageSink,
  type AiUsageContext,
  type AiUsageEvent,
  type AiUsageSink,
} from '../../usage/aiUsageMeter';

/**
 * #31 decision 28 — the metering middleware: every model call made through the AI SDK adapter is
 * budget-checked before and recorded after, with the usage context of the run that made it.
 */

const usage = {
  inputTokens: { total: 1200, noCache: 200, cacheRead: 1000, cacheWrite: 0 },
  outputTokens: { total: 300, text: 300, reasoning: 0 },
};

const target = { modelId: 'gpt-test', provider: 'openai' as const };

const textModel = (text = 'Hello.') => new MockLanguageModelV4({
  doGenerate: {
    content: [{ type: 'text', text }],
    finishReason: { unified: 'stop', raw: 'stop' },
    usage,
    warnings: [],
  },
});

const streamModel = () => new MockLanguageModelV4({
  doStream: {
    stream: convertArrayToReadableStream([
      { type: 'stream-start', warnings: [] },
      { type: 'text-start', id: 't1' },
      { type: 'text-delta', id: 't1', delta: 'Hi' },
      { type: 'text-end', id: 't1' },
      { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
    ]),
  },
});

type Recorder = AiUsageSink & { events: AiUsageEvent[]; checks: AiUsageContext[] };

const recorder = (overrides: Partial<AiUsageSink> = {}): Recorder => {
  const events: AiUsageEvent[] = [];
  const checks: AiUsageContext[] = [];
  return {
    events,
    checks,
    checkBudget: overrides.checkBudget ?? (async (_target, context) => { checks.push(context); }),
    record: overrides.record ?? (async (event) => { events.push(event); }),
  };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  setAiUsageSink(null);
  vi.unstubAllGlobals();
});

describe('#31 decision 28 — usage meter', () => {
  it('reads the v4 nested usage and the flat shape of older providers', () => {
    expect(toAiCallUsage(usage)).toEqual({ inputTokens: 1200, outputTokens: 300, cachedInputTokens: 1000 });
    expect(toAiCallUsage({ inputTokens: 50, outputTokens: 7, cachedInputTokens: 20 })).toEqual({ inputTokens: 50, outputTokens: 7, cachedInputTokens: 20 });
    expect(toAiCallUsage(undefined)).toEqual({ inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 });
  });

  it('records a generate call of an agent run with its user, kind and run', async () => {
    const sink = recorder();
    setAiUsageSink(sink);
    const chat = createAiSdkChat({ model: meterLanguageModel(textModel(), target), turnTag: 'openai.responses' });

    const text = await runWithAiUsageContext({ userId: 7, kind: 'coding', runKey: 'run-1' }, () => (
      chat.chat([{ role: 'user', content: 'hi' }])
    ));
    await flush();

    expect(text).toBe('Hello.');
    expect(sink.checks).toEqual([{ userId: 7, kind: 'coding', runKey: 'run-1' }]);
    expect(sink.events).toHaveLength(1);
    expect(sink.events[0]).toMatchObject({
      modelId: 'gpt-test',
      provider: 'openai',
      inputTokens: 1200,
      outputTokens: 300,
      cachedInputTokens: 1000,
      context: { userId: 7, kind: 'coding', runKey: 'run-1' },
    });
  });

  it('records an Ask chat stream when the stream finishes', async () => {
    const sink = recorder();
    setAiUsageSink(sink);
    const chat = createAiSdkChat({ model: meterLanguageModel(streamModel(), target), turnTag: 'openai.responses' });

    const deltas: string[] = [];
    await runWithAiUsageContext({ userId: 3, kind: 'chat' }, () => (
      chat.streamChat([{ role: 'user', content: 'hi' }], undefined, (delta) => deltas.push(delta))
    ));
    await flush();

    expect(deltas.join('')).toBe('Hi');
    expect(sink.events).toHaveLength(1);
    expect(sink.events[0]).toMatchObject({ inputTokens: 1200, outputTokens: 300, context: { userId: 3, kind: 'chat' } });
  });

  it('a nested context keeps the parent user and run and sets its own kind (draft task inside a run)', async () => {
    const sink = recorder();
    setAiUsageSink(sink);
    const chat = createAiSdkChat({ model: meterLanguageModel(textModel(), target), turnTag: 'openai.responses' });

    await runWithAiUsageContext({ userId: 9, kind: 'coding', runKey: 'run-2' }, () => (
      runWithAiUsageContext({ kind: 'draft:server-function', userId: undefined }, () => chat.chat([{ role: 'user', content: 'x' }]))
    ));
    await flush();

    expect(sink.events[0]!.context).toEqual({ userId: 9, kind: 'draft:server-function', runKey: 'run-2' });
  });

  it('records embeddings with kind embedding from the token count', async () => {
    const sink = recorder();
    setAiUsageSink(sink);
    const model = new MockEmbeddingModelV4({
      maxEmbeddingsPerCall: 10,
      doEmbed: { embeddings: [[0.1, 0.2], [0.3, 0.4]], usage: { tokens: 42 }, warnings: [] },
    });
    const embed = createAiSdkEmbedder(model, 5_000, { modelId: 'embed-test', provider: 'openai' });

    const vectors = await runWithAiUsageContext({ userId: 4 }, () => embed(['a', 'b']));
    await flush();

    expect(vectors).toHaveLength(2);
    expect(sink.checks).toEqual([{ userId: 4, kind: 'embedding' }]);
    expect(sink.events[0]).toMatchObject({ modelId: 'embed-test', inputTokens: 42, outputTokens: 0, context: { userId: 4, kind: 'embedding' } });
  });

  it('refuses the call before it reaches the model when the budget is spent', async () => {
    const model = textModel();
    const sink = recorder({ checkBudget: async () => { throw new AiBudgetExceededError('alice-month', 'month'); } });
    setAiUsageSink(sink);
    const chat = createAiSdkChat({ model: meterLanguageModel(model, target), turnTag: 'openai.responses' });

    const error = await chat.chat([{ role: 'user', content: 'hi' }]).catch((caught: unknown) => caught);

    expect(isAiBudgetExceededError(error)).toBe(true);
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(sink.events).toHaveLength(0);
  });

  it('a failing ledger write never breaks the model call', async () => {
    const warn = vi.fn();
    setAiUsageSink(recorder({ record: async () => { warn(); throw new Error('database down'); } }));
    const chat = createAiSdkChat({ model: meterLanguageModel(textModel('Still here.'), target), turnTag: 'openai.responses' });

    await expect(chat.chat([{ role: 'user', content: 'hi' }])).resolves.toBe('Still here.');
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);

    setAiUsageSink(recorder({ record: () => { throw new Error('sync failure'); } }));
    await expect(chat.chat([{ role: 'user', content: 'hi' }])).resolves.toBe('Still here.');
  });

  it('stops a run at its next model call once the spend reaches the limit', async () => {
    // A tiny ledger: each call costs its output tokens; the budget is 500.
    let spent = 0;
    const sink: AiUsageSink = {
      checkBudget: async () => { if (spent >= 500) throw new AiBudgetExceededError('bob-day', 'day'); },
      record: async (event) => { spent += event.outputTokens; },
    };
    setAiUsageSink(sink);
    const model = textModel();
    const chat = createAiSdkChat({ model: meterLanguageModel(model, target), turnTag: 'openai.responses' });

    const steps: string[] = [];
    const error = await runWithAiUsageContext({ userId: 5, kind: 'coding' }, async () => {
      for (let step = 0; step < 5; step += 1) {
        // eslint-disable-next-line no-await-in-loop
        steps.push(await chat.chat([{ role: 'user', content: `step ${step}` }]));
        // eslint-disable-next-line no-await-in-loop
        await flush();
      }
    }).catch((caught: unknown) => caught);

    expect(isAiBudgetExceededError(error)).toBe(true);
    expect(steps).toHaveLength(2);
    expect(model.doGenerateCalls).toHaveLength(2);
  });
  it('every provider the adapter builds is metered under its Settings model id', async () => {
    const sink = recorder();
    setAiUsageSink(sink);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      id: 'c1',
      object: 'chat.completion',
      created: 1,
      model: 'gpt-x',
      choices: [{ index: 0, message: { role: 'assistant', content: 'Done.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, prompt_tokens_details: { cached_tokens: 60 } },
    }), { status: 200, headers: { 'content-type': 'application/json' } })));
    const provider = createAiSdkProvider('openai', {
      displayName: 'test', modelId: 'gpt-x', apiKey: 'k', baseUrl: 'https://proxy.example.com/v1', usageModelId: 'openai-gpt-x',
    });

    await expect(runWithAiUsageContext({ userId: 11, kind: 'chat' }, () => provider.chat([{ role: 'user', content: 'hi' }]))).resolves.toBe('Done.');
    await flush();

    expect(sink.events).toHaveLength(1);
    expect(sink.events[0]).toMatchObject({
      modelId: 'openai-gpt-x', provider: 'openai', inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, context: { userId: 11, kind: 'chat' },
    });
  });
});
