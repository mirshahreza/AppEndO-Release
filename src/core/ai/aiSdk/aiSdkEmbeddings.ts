import { embedMany, type EmbeddingModel } from 'ai';
import { withRunAbortSignal } from '../agent/runAbort';
import { checkAiBudget, recordAiUsage, type AiUsageTarget } from '../usage/aiUsageMeter';

/**
 * #31 Phase 1 — embeddings through `embedMany` for every provider that has an embeddings API
 * (OpenAI, Azure OpenAI, Gemini, OpenAI-compatible, Ollama). One vector per input, same order;
 * the SDK splits large batches into the provider's own per-call limit.
 *
 * #31 decision 28 — metered like chat calls: a budget check first, then one ledger row of kind
 * `embedding` with the input tokens the provider reported (some local servers report none).
 */
export type AiSdkEmbeddingModel = Exclude<EmbeddingModel, string>;

const DEFAULT_TIMEOUT_MS = 60_000;

const EMBEDDING_KIND = 'embedding';

export const createAiSdkEmbedder = (
  model: AiSdkEmbeddingModel,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  usageTarget?: AiUsageTarget,
) => (
  async (texts: string[]): Promise<number[][]> => {
    if (texts.length === 0) return [];
    if (usageTarget) await checkAiBudget(usageTarget, EMBEDDING_KIND);
    const { embeddings, usage } = await embedMany({
      model,
      values: texts,
      maxRetries: 0,
      abortSignal: withRunAbortSignal(AbortSignal.timeout(timeoutMs)),
    });
    if (usageTarget) {
      recordAiUsage(usageTarget, { inputTokens: usage?.tokens ?? 0, outputTokens: 0, cachedInputTokens: 0 }, EMBEDDING_KIND);
    }
    if (embeddings.length !== texts.length) {
      throw new Error(`Embeddings API returned ${embeddings.length} vectors for ${texts.length} inputs.`);
    }
    return embeddings;
  }
);
