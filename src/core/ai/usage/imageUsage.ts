import { recordAiUsage, type AiUsageTarget } from './aiUsageMeter';

/** #327 P7 — image calls do not go through the AI SDK, so they are metered here. */
export const IMAGE_USAGE_KIND = 'image';

/** One 1024x1024 image at high quality. Used when the provider does not say what a picture took. */
const UNREPORTED_IMAGE_OUTPUT_TOKENS = 4_160;

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

export const recordImageUsage = (target: AiUsageTarget, response: unknown): void => {
  const usage = (response as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage;
  recordAiUsage(target, {
    inputTokens: count(usage?.input_tokens),
    outputTokens: count(usage?.output_tokens) || UNREPORTED_IMAGE_OUTPUT_TOKENS,
    cachedInputTokens: 0,
  }, IMAGE_USAGE_KIND);
};
