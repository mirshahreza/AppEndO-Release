import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import type { AiCallUsage } from '../../../shared/api/contracts/ai/aiCost';
import { checkAiBudget, recordAiUsage, type AiUsageTarget } from '../usage/aiUsageMeter';
import type { AiSdkModel } from './aiSdkChat';

/**
 * #31 decision 28 — the one place every language-model call is metered ("AI SDK telemetry to our
 * own store"). A middleware around each model the adapter builds sees every call the SDK makes —
 * `generateText`, `streamText`, and each step of a tool loop — so no caller can skip it:
 *
 * - before the call: the budget check (`checkAiBudget`), which may refuse the call;
 * - after it: the token counts (`recordAiUsage`) — on `doGenerate`'s result, or on the stream's
 *   `finish` part. Recording never throws into the call.
 *
 * Nothing is exported to an outside telemetry service.
 */

type ProviderUsage = {
  inputTokens?: { total?: number; cacheRead?: number } | number;
  outputTokens?: { total?: number } | number;
  cachedInputTokens?: number;
};

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

/** Provider usage (v4 shape, or the flat v2 shape of older providers) → our token counts. */
export const toAiCallUsage = (usage: unknown): AiCallUsage => {
  const raw = (usage && typeof usage === 'object' ? usage : {}) as ProviderUsage;
  const input = raw.inputTokens;
  const output = raw.outputTokens;
  return {
    inputTokens: typeof input === 'object' && input ? count(input.total) : count(input),
    outputTokens: typeof output === 'object' && output ? count(output.total) : count(output),
    cachedInputTokens: typeof input === 'object' && input ? count(input.cacheRead) : count(raw.cachedInputTokens),
  };
};

const meteringMiddleware = (target: AiUsageTarget): LanguageModelMiddleware => ({
  specificationVersion: 'v4',
  wrapGenerate: async ({ doGenerate }) => {
    await checkAiBudget(target);
    const result = await doGenerate();
    recordAiUsage(target, toAiCallUsage(result.usage));
    return result;
  },
  wrapStream: async ({ doStream }) => {
    await checkAiBudget(target);
    const { stream, ...rest } = await doStream();
    let recorded = false;
    return {
      ...rest,
      stream: stream.pipeThrough(new TransformStream({
        transform(part, controller) {
          if (!recorded && part.type === 'finish') {
            recorded = true;
            recordAiUsage(target, toAiCallUsage(part.usage));
          }
          controller.enqueue(part);
        },
      })),
    };
  },
});

/** The model, metered: budget check before each call, its tokens to the ledger after. */
export const meterLanguageModel = (model: AiSdkModel, target: AiUsageTarget): AiSdkModel => wrapLanguageModel({
  model: model as Parameters<typeof wrapLanguageModel>[0]['model'],
  middleware: meteringMiddleware(target),
});
