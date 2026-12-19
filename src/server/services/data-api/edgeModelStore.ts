import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  acquireRuntimeLock,
  atomicWriteText,
  ensureRuntimeDirs,
  releaseRuntimeLock,
} from '../../../core/runtime/RuntimeFileStore';
import {
  EDGE_MODELS_INDEX_PATH,
  EDGE_MODELS_LOCAL_INDEX_PATH,
  isProductEdgeModelDataSourceId,
  runtimeDirs,
} from '../../../core/runtime/runtimePaths';
import {
  edgeModelDefinitionSchema,
  type EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import { markRuntimeOperationsDirty } from '../api-catalog/runtimeOperationsFreshness';

type EdgeModelIndexEntry = {
  id: string;
  fileName: string;
};

type EdgeModelIndex = {
  schema: 'append-edge-models-index';
  schemaVersion: '1.0.0';
  updatedAt: string;
  models: EdgeModelIndexEntry[];
};

type EdgeModelLayer = 'tracked' | 'overlay';

const LOCK_NAME = 'edge-models';

const layerConfig = (layer: EdgeModelLayer) => (
  layer === 'tracked'
    ? {
      dir: runtimeDirs.edgeModels,
      indexPath: EDGE_MODELS_INDEX_PATH,
    }
    : {
      dir: runtimeDirs.edgeModelsLocal,
      indexPath: EDGE_MODELS_LOCAL_INDEX_PATH,
    }
);

const makeEmptyIndex = (): EdgeModelIndex => ({
  schema: 'append-edge-models-index',
  schemaVersion: '1.0.0',
  updatedAt: new Date().toISOString(),
  models: [],
});

const modelFilePath = (layer: EdgeModelLayer, fileName: string): string => (
  path.join(layerConfig(layer).dir, fileName)
);

const indexSignature = (index: EdgeModelIndex): string => JSON.stringify({
  schema: index.schema,
  schemaVersion: index.schemaVersion,
  models: index.models,
});

const readIndexAt = (indexPath: string): EdgeModelIndex => {
  if (!fs.existsSync(indexPath)) {
    return makeEmptyIndex();
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as EdgeModelIndex;
    return {
      ...makeEmptyIndex(),
      ...parsed,
      models: Array.isArray(parsed.models) ? parsed.models : [],
    };
  } catch {
    return makeEmptyIndex();
  }
};

const writeIndexAt = (indexPath: string, index: EdgeModelIndex): void => {
  const previous = readIndexAt(indexPath);
  if (indexSignature(previous) === indexSignature(index)) {
    return;
  }
  const next: EdgeModelIndex = {
    ...index,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteText(indexPath, JSON.stringify(next, null, 2), runtimeDirs.workspaceTemp);
};

const readTrackedIndex = (): EdgeModelIndex => readIndexAt(EDGE_MODELS_INDEX_PATH);
const readOverlayIndex = (): EdgeModelIndex => readIndexAt(EDGE_MODELS_LOCAL_INDEX_PATH);

const writeLayerIndex = (layer: EdgeModelLayer, index: EdgeModelIndex): void => {
  writeIndexAt(layerConfig(layer).indexPath, index);
};

export const ensureEdgeModelStoreDirs = (): void => {
  ensureRuntimeDirs([
    runtimeDirs.edgeModels,
    runtimeDirs.edgeModelsLocal,
    runtimeDirs.edgeModelsLocks,
    runtimeDirs.edgeModelsLocalLocks,
    runtimeDirs.workspaceTemp,
  ]);
};

const readModelFile = (layer: EdgeModelLayer, fileName: string): EdgeModelDefinition | null => {
  const filePath = modelFilePath(layer, fileName);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    // Drop retired labels.description if present in older runtime files.
    if (parsed.labels && typeof parsed.labels === 'object') {
      const labels = { ...(parsed.labels as Record<string, unknown>) };
      delete labels.description;
      parsed.labels = labels;
    }
    return edgeModelDefinitionSchema.parse(parsed);
  } catch {
    return null;
  }
};

const writeModelFile = (layer: EdgeModelLayer, fileName: string, model: EdgeModelDefinition): void => {
  atomicWriteText(
    modelFilePath(layer, fileName),
    JSON.stringify(model, null, 2),
    runtimeDirs.workspaceTemp,
  );
};

const layerHasId = (index: EdgeModelIndex, id: string): boolean => (
  index.models.some((item) => item.id === id)
);

const resolveLayerForSave = (model: EdgeModelDefinition): EdgeModelLayer => {
  if (layerHasId(readTrackedIndex(), model.id)) {
    return 'tracked';
  }
  if (layerHasId(readOverlayIndex(), model.id)) {
    return 'overlay';
  }
  if (model.id.startsWith('em_ops_') || isProductEdgeModelDataSourceId(model.dataSourceId)) {
    return 'tracked';
  }
  return 'overlay';
};

const findLocatedEntry = (id: string): { layer: EdgeModelLayer; entry: EdgeModelIndexEntry } | null => {
  const tracked = readTrackedIndex().models.find((item) => item.id === id);
  if (tracked) {
    return { layer: 'tracked', entry: tracked };
  }
  const overlay = readOverlayIndex().models.find((item) => item.id === id);
  if (overlay) {
    return { layer: 'overlay', entry: overlay };
  }
  return null;
};

export const listEdgeModels = (): EdgeModelDefinition[] => {
  ensureEdgeModelStoreDirs();
  const tracked = readTrackedIndex();
  const overlay = readOverlayIndex();
  const seen = new Set(tracked.models.map((item) => item.id));
  const entries: Array<{ layer: EdgeModelLayer; entry: EdgeModelIndexEntry }> = [
    ...tracked.models.map((entry) => ({ layer: 'tracked' as const, entry })),
    ...overlay.models
      .filter((entry) => !seen.has(entry.id))
      .map((entry) => ({ layer: 'overlay' as const, entry })),
  ];
  return entries
    .map(({ layer, entry }) => readModelFile(layer, entry.fileName))
    .filter((model): model is EdgeModelDefinition => Boolean(model));
};

export const getEdgeModelById = (id: string): EdgeModelDefinition | null => {
  const located = findLocatedEntry(id);
  if (!located) {
    return null;
  }
  return readModelFile(located.layer, located.entry.fileName);
};

export const saveEdgeModel = (model: EdgeModelDefinition): EdgeModelDefinition => {
  ensureEdgeModelStoreDirs();
  if (!acquireRuntimeLock(runtimeDirs.edgeModelsLocks, LOCK_NAME)) {
    throw new Error('Edge model store is locked by another process.');
  }

  try {
    const labels = { ...model.labels } as Record<string, unknown>;
    delete labels.description;
    const parsed = edgeModelDefinitionSchema.parse({
      ...model,
      labels,
    });
    const layer = resolveLayerForSave(parsed);
    const index = readIndexAt(layerConfig(layer).indexPath);
    const fileName = `${parsed.id}.json`;
    const existing = index.models.find((item) => item.id === parsed.id);
    const nextModels = existing
      ? index.models
      : [...index.models, { id: parsed.id, fileName }];

    writeModelFile(layer, fileName, parsed);
    writeLayerIndex(layer, {
      ...index,
      models: nextModels,
    });
    // Runtime Data API operations take field texts and search synonyms from the model.
    markRuntimeOperationsDirty();
    return parsed;
  } finally {
    releaseRuntimeLock(runtimeDirs.edgeModelsLocks, LOCK_NAME);
  }
};

export const deleteEdgeModel = (id: string): boolean => {
  ensureEdgeModelStoreDirs();
  if (!acquireRuntimeLock(runtimeDirs.edgeModelsLocks, LOCK_NAME)) {
    throw new Error('Edge model store is locked by another process.');
  }

  try {
    const located = findLocatedEntry(id);
    if (!located) {
      return false;
    }

    const filePath = modelFilePath(located.layer, located.entry.fileName);
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }

    const index = readIndexAt(layerConfig(located.layer).indexPath);
    writeLayerIndex(located.layer, {
      ...index,
      models: index.models.filter((item) => item.id !== id),
    });
    return true;
  } finally {
    releaseRuntimeLock(runtimeDirs.edgeModelsLocks, LOCK_NAME);
  }
};

export const listEdgeModelIndexIds = (): string[] => {
  ensureEdgeModelStoreDirs();
  const tracked = readTrackedIndex();
  const overlay = readOverlayIndex();
  const seen = new Set(tracked.models.map((item) => item.id));
  return [
    ...tracked.models.map((entry) => entry.id),
    ...overlay.models.filter((entry) => !seen.has(entry.id)).map((entry) => entry.id),
  ];
};

export const createEdgeModelId = (): string => (
  `em_${crypto.randomBytes(8).toString('hex')}`
);
