import { embedMany, type EmbeddingModel } from 'ai';
import { withRunAbortSignal } from '../agent/runAbort';

/**
 * #31 Phase 1 — embeddings through `embedMany` for every provider that has an embeddings API
 * (OpenAI, Azure OpenAI, Gemini, OpenAI-compatible, Ollama). One vector per input, same order;
 * the SDK splits large batches into the provider's own per-call limit.
 */
export type AiSdkEmbeddingModel = Exclude<EmbeddingModel, string>;

const DEFAULT_TIMEOUT_MS = 60_000;

export const createAiSdkEmbedder = (model: AiSdkEmbeddingModel, timeoutMs = DEFAULT_TIMEOUT_MS) => (
  async (texts: string[]): Promise<number[][]> => {
    if (texts.length === 0) return [];
    const { embeddings } = await embedMany({
      model,
      values: texts,
      maxRetries: 0,
      abortSignal: withRunAbortSignal(AbortSignal.timeout(timeoutMs)),
    });
    if (embeddings.length !== texts.length) {
      throw new Error(`Embeddings API returned ${embeddings.length} vectors for ${texts.length} inputs.`);
    }
    return embeddings;
  }
);
