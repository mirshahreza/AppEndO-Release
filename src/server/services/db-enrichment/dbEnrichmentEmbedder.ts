import {
  findDbEnrichmentEmbeddingModel,
  type DbEnrichmentEmbeddingModelState,
} from '../../../shared/api/contracts/db-enrichment';
import {
  isLocalModelOnDisk,
  loadLocalFeatureExtractor,
  type LocalFeatureExtractor,
} from '../../../core/ai/providers/localFeatureExtractor';

/**
 * #112 Phase 5 — the local multilingual embedding models of the knowledge index. A model loads
 * lazily on first use (downloading it once) and stays loaded; a failure is remembered for a while
 * so search falls back to words instead of retrying on every request.
 */

export type DbEnrichmentEmbeddingModelStatus = {
  state: DbEnrichmentEmbeddingModelState;
  progressPercent: number | null;
  error: string | null;
};

const FAILURE_COOLDOWN_MS = 5 * 60 * 1000;

const extractors = new Map<string, Promise<LocalFeatureExtractor>>();
const statuses = new Map<string, DbEnrichmentEmbeddingModelStatus>();
const failedAt = new Map<string, number>();

/** Test seam: replaces the model loader. */
let loader: typeof loadLocalFeatureExtractor = loadLocalFeatureExtractor;
export const setDbEnrichmentExtractorLoaderForTests = (next: typeof loadLocalFeatureExtractor | null): void => {
  loader = next ?? loadLocalFeatureExtractor;
  extractors.clear();
  statuses.clear();
  failedAt.clear();
};

export const getDbEnrichmentEmbeddingModelStatus = (modelId: string): DbEnrichmentEmbeddingModelStatus => {
  const known = statuses.get(modelId);
  if (known) return { ...known };
  return { state: isLocalModelOnDisk(modelId) ? 'ready' : 'missing', progressPercent: null, error: null };
};

const getExtractor = (modelId: string): Promise<LocalFeatureExtractor> => {
  const pending = extractors.get(modelId);
  if (pending) return pending;
  const failed = failedAt.get(modelId);
  if (failed !== undefined && Date.now() - failed < FAILURE_COOLDOWN_MS) {
    return Promise.reject(new Error(statuses.get(modelId)?.error ?? 'The embedding model failed to load.'));
  }
  if (!findDbEnrichmentEmbeddingModel(modelId)) {
    return Promise.reject(new Error(`Unknown embedding model "${modelId}".`));
  }
  if (!isLocalModelOnDisk(modelId)) statuses.set(modelId, { state: 'downloading', progressPercent: 0, error: null });
  const promise = loader(modelId, (progressPercent) => {
    statuses.set(modelId, { state: 'downloading', progressPercent, error: null });
  }).then((extractor) => {
    statuses.set(modelId, { state: 'ready', progressPercent: null, error: null });
    failedAt.delete(modelId);
    return extractor;
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    statuses.set(modelId, { state: 'error', progressPercent: null, error: message });
    failedAt.set(modelId, Date.now());
    extractors.delete(modelId);
    throw error;
  });
  extractors.set(modelId, promise);
  return promise;
};

const embed = async (modelId: string, texts: string[], batchSize: number): Promise<Float32Array[]> => {
  if (texts.length === 0) return [];
  const extractor = await getExtractor(modelId);
  const vectors: Float32Array[] = [];
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const output = await extractor(texts.slice(offset, offset + batchSize), { pooling: 'mean', normalize: true });
    for (const vector of output.tolist()) vectors.push(Float32Array.from(vector));
  }
  if (vectors.length !== texts.length) {
    throw new Error(`The embedding model returned ${vectors.length} vectors for ${texts.length} texts.`);
  }
  return vectors;
};

/** Embeddings of indexed texts (with the model's passage prefix). */
export const embedPassages = (modelId: string, texts: string[], batchSize: number): Promise<Float32Array[]> => {
  const prefix = findDbEnrichmentEmbeddingModel(modelId)?.passagePrefix ?? '';
  return embed(modelId, texts.map((text) => `${prefix}${text}`), batchSize);
};

/** The embedding of a search (with the model's query prefix). */
export const embedQuery = async (modelId: string, text: string): Promise<Float32Array> => {
  const prefix = findDbEnrichmentEmbeddingModel(modelId)?.queryPrefix ?? '';
  const [vector] = await embed(modelId, [`${prefix}${text}`], 1);
  return vector;
};

/** Float32 vector ↔ base64 text, the way the index table stores it. */
export const encodeVector = (vector: Float32Array): string => Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString('base64');

export const decodeVector = (encoded: string): Float32Array => {
  const bytes = Buffer.from(encoded, 'base64');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4));
};

/** Cosine similarity of two normalized vectors (their dot product). */
export const dotProduct = (a: Float32Array, b: Float32Array): number => {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += a[index] * b[index];
  return sum;
};
