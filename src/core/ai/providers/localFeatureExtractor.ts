import fs from 'node:fs';
import path from 'node:path';

/**
 * Local (in-process) text embedding models via Transformers.js, ONNX on CPU. Model files live
 * under `workspace/models/embeddings/<repo-id>/` and are downloaded on first use.
 */

export const LOCAL_EMBEDDINGS_MODELS_DIR = ['workspace', 'models', 'embeddings'] as const;

export type LocalFeatureExtractor = (
  texts: string[],
  options: { pooling: 'mean'; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;

type ProgressPayload = {
  progress?: number;
  loaded?: number;
  total?: number;
};

/** Where the quantized ONNX file of a model sits once downloaded. */
export const localModelOnnxPath = (modelId: string): string => {
  const [org, ...rest] = modelId.split('/');
  return path.join(process.cwd(), ...LOCAL_EMBEDDINGS_MODELS_DIR, org, ...rest, 'onnx', 'model_quantized.onnx');
};

export const isLocalModelOnDisk = (modelId: string): boolean => {
  try {
    return fs.existsSync(localModelOnnxPath(modelId));
  } catch {
    return false;
  }
};

const progressPercentOf = (payload: ProgressPayload): number | null => {
  if (typeof payload.progress === 'number' && Number.isFinite(payload.progress)) {
    // Transformers.js reports 0–100 for files and 0–1 elsewhere.
    const value = payload.progress > 1 ? payload.progress : payload.progress * 100;
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof payload.loaded === 'number' && typeof payload.total === 'number' && payload.total > 0) {
    return Math.max(0, Math.min(100, Math.round((payload.loaded / payload.total) * 100)));
  }
  return null;
};

/** Loads (and downloads on first use) the feature-extraction pipeline of one model, quantized to 8 bits. */
export const loadLocalFeatureExtractor = async (
  modelId: string,
  onProgress?: (percent: number) => void,
): Promise<LocalFeatureExtractor> => {
  // Opaque + vite-ignore: keep transformers out of the Vite client scanner/optimizer.
  const transformersSpec = ['@huggingface', 'transformers'].join('/');
  const { pipeline, env } = await import(/* @vite-ignore */ transformersSpec) as {
    pipeline: (...args: unknown[]) => Promise<unknown>;
    env: { cacheDir: string; localModelPath: string; allowLocalModels: boolean };
  };
  const modelsRoot = path.join(process.cwd(), ...LOCAL_EMBEDDINGS_MODELS_DIR);
  env.cacheDir = modelsRoot;
  env.localModelPath = modelsRoot;
  env.allowLocalModels = true;
  const extractor = await pipeline('feature-extraction', modelId, {
    dtype: 'q8',
    progress_callback: (payload: ProgressPayload) => {
      const percent = progressPercentOf(payload);
      if (percent !== null) onProgress?.(percent);
    },
  });
  return extractor as unknown as LocalFeatureExtractor;
};
