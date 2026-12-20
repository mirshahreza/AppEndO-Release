import { CODE_EMBEDDINGS_ENABLED } from '../../../shared/api/contracts/ai/codeEmbeddingsGate';
import {
  LOCAL_EMBEDDINGS_MODEL_ID,
  type LocalEmbeddingsModelStatus,
} from '../../../shared/api/contracts/ai/localEmbeddingsModel';
import { isLocalModelOnDisk, loadLocalFeatureExtractor, type LocalFeatureExtractor } from './localFeatureExtractor';

const DISABLED_STATUS: LocalEmbeddingsModelStatus = {
  modelId: LOCAL_EMBEDDINGS_MODEL_ID,
  state: 'error',
  progressPercent: null,
  error: 'Code embeddings temporarily disabled.',
};

type FeatureExtractor = LocalFeatureExtractor;

let extractorPromise: Promise<FeatureExtractor> | null = null;

const isLocalEmbeddingsModelOnDisk = (): boolean => isLocalModelOnDisk(LOCAL_EMBEDDINGS_MODEL_ID);

const buildInitialStatus = (): LocalEmbeddingsModelStatus => {
  if (!CODE_EMBEDDINGS_ENABLED) {
    return { ...DISABLED_STATUS };
  }
  return {
    modelId: LOCAL_EMBEDDINGS_MODEL_ID,
    state: isLocalEmbeddingsModelOnDisk() ? 'ready' : 'missing',
    progressPercent: null,
    error: null,
  };
};

let status: LocalEmbeddingsModelStatus = buildInitialStatus();

export const getLocalEmbeddingsModelStatus = (): LocalEmbeddingsModelStatus => (
  CODE_EMBEDDINGS_ENABLED ? { ...status } : { ...DISABLED_STATUS }
);

const setStatus = (patch: Partial<LocalEmbeddingsModelStatus>): void => {
  status = { ...status, ...patch };
};

const loadExtractor = async (): Promise<FeatureExtractor> => {
  if (!CODE_EMBEDDINGS_ENABLED) {
    throw new Error(DISABLED_STATUS.error ?? 'Code embeddings temporarily disabled.');
  }
  return loadLocalFeatureExtractor(LOCAL_EMBEDDINGS_MODEL_ID, (progressPercent) => {
    setStatus({ state: 'downloading', progressPercent, error: null });
  });
};

const getExtractor = (): Promise<FeatureExtractor> => {
  if (!CODE_EMBEDDINGS_ENABLED) {
    setStatus({ ...DISABLED_STATUS });
    return Promise.reject(new Error(DISABLED_STATUS.error ?? 'Code embeddings temporarily disabled.'));
  }

  if (!extractorPromise) {
    const hadFilesOnDisk = isLocalEmbeddingsModelOnDisk();
    if (!hadFilesOnDisk) {
      setStatus({ state: 'downloading', progressPercent: 0, error: null });
    }

    extractorPromise = loadExtractor()
      .then((extractor) => {
        setStatus({ state: 'ready', progressPercent: 100, error: null });
        return extractor;
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setStatus({
          state: 'error',
          progressPercent: null,
          error: message,
        });
        extractorPromise = null;
        throw error;
      });
  }
  return extractorPromise;
};

/**
 * Refresh on-disk status only. Do NOT load the ONNX / transformers.js pipeline here —
 * eager load pinned multi‑GB RAM in the main Node process and made every subsequent
 * restart thrash under memory pressure. The extractor stays lazy until first embed.
 */
export const warmLocalEmbeddingsModelInBackground = (): void => {
  if (!CODE_EMBEDDINGS_ENABLED) {
    setStatus({ ...DISABLED_STATUS });
    return;
  }
  if (isLocalEmbeddingsModelOnDisk()) {
    setStatus({ state: 'ready', progressPercent: 100, error: null });
    return;
  }
  setStatus({ state: 'missing', progressPercent: null, error: null });
};

export const getLocalEmbeddingsExtractor = (): Promise<FeatureExtractor> => getExtractor();
