import fs from 'fs';
import path from 'path';
import {
  acquireRuntimeLock,
  atomicWriteText,
  ensureRuntimeDirs,
  releaseRuntimeLock,
} from '../../../core/runtime/RuntimeFileStore';
import {
  EDGE_MODEL_STUDIO_META_INDEX_PATH,
  EDGE_MODEL_STUDIO_META_LOCAL_INDEX_PATH,
  isProductEdgeModelDataSourceId,
  runtimeDirs,
} from '../../../core/runtime/runtimePaths';
import {
  createEmptyEdgeModelStudioMeta,
  edgeModelStudioMetaSchema,
  type EdgeModelDefinition,
  type EdgeModelStudioMeta,
  type UpsertEdgeModelStudioMetaInput,
} from '../../../shared/api/contracts/data-api';
import {
  MODEL_STORY_EXTENSION_KEY,
  isModelStoryEmpty,
  readModelStoryFromExtensions,
} from '../../../shared/lib/edgeModelStory';
import { getEdgeModelById } from './edgeModelStore';
import {
  migrateLegacyInterfaceNotesFromStudioMetaInput,
  migrateLegacyInterfaceNotesFromStudioMetaJson,
} from './migrateStudioMetaInterfaceNotes';

type StudioMetaSchemaIdentity = {
  dataSourceId: string;
  objectType: 'TABLE' | 'VIEW';
  objectName: string;
};

type StudioMetaIndexItem = {
  schemaKey: string;
  edgeModelId: string | null;
  fileName: string;
};

type StudioMetaIndex = {
  schema: 'append-edge-model-studio-meta-index';
  schemaVersion: '1.1.0';
  updatedAt: string;
  items: StudioMetaIndexItem[];
};

type MetaLayer = 'tracked' | 'overlay';

type LocatedMetaItem = StudioMetaIndexItem & { layer: MetaLayer };

const LOCK_NAME = 'edge-model-studio-meta';

export const studioMetaSchemaKey = (identity: StudioMetaSchemaIdentity): string => (
  `${identity.dataSourceId}::${identity.objectType}::${identity.objectName}`
);

const studioMetaIdentityFromModel = (
  model: Pick<EdgeModelDefinition, 'dataSourceId' | 'objectType' | 'objectName'>,
): StudioMetaSchemaIdentity => ({
  dataSourceId: model.dataSourceId,
  objectType: model.objectType,
  objectName: model.objectName,
});

const makeEmptyIndex = (): StudioMetaIndex => ({
  schema: 'append-edge-model-studio-meta-index',
  schemaVersion: '1.1.0',
  updatedAt: new Date().toISOString(),
  items: [],
});

const layerConfig = (layer: MetaLayer) => (
  layer === 'tracked'
    ? {
      dir: runtimeDirs.edgeModelStudioMeta,
      indexPath: EDGE_MODEL_STUDIO_META_INDEX_PATH,
    }
    : {
      dir: runtimeDirs.edgeModelStudioMetaLocal,
      indexPath: EDGE_MODEL_STUDIO_META_LOCAL_INDEX_PATH,
    }
);

const indexSignature = (index: StudioMetaIndex): string => JSON.stringify({
  schema: index.schema,
  schemaVersion: index.schemaVersion,
  items: index.items,
});

const metaFilePath = (layer: MetaLayer, fileName: string): string => (
  path.join(layerConfig(layer).dir, fileName)
);

const parseIndexItems = (parsed: {
  items?: Array<{ schemaKey?: unknown; edgeModelId?: unknown; fileName?: unknown }>;
}): StudioMetaIndexItem[] => (
  Array.isArray(parsed.items)
    ? parsed.items.flatMap((item): StudioMetaIndexItem[] => {
      const fileName = typeof item.fileName === 'string' ? item.fileName.trim() : '';
      if (!fileName) {
        return [];
      }
      const edgeModelId = typeof item.edgeModelId === 'string' && item.edgeModelId.trim()
        ? item.edgeModelId.trim()
        : null;
      const schemaKey = typeof item.schemaKey === 'string' ? item.schemaKey.trim() : '';
      return [{ schemaKey, edgeModelId, fileName }];
    })
    : []
);

const readLayerIndex = (layer: MetaLayer): StudioMetaIndex => {
  const indexPath = layerConfig(layer).indexPath;
  if (!fs.existsSync(indexPath)) {
    return makeEmptyIndex();
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as {
      items?: Array<{ schemaKey?: unknown; edgeModelId?: unknown; fileName?: unknown }>;
    };
    return {
      ...makeEmptyIndex(),
      items: parseIndexItems(parsed),
    };
  } catch {
    return makeEmptyIndex();
  }
};

const writeLayerIndex = (layer: MetaLayer, index: StudioMetaIndex): void => {
  const previous = readLayerIndex(layer);
  const next: StudioMetaIndex = {
    ...index,
    schemaVersion: '1.1.0',
  };
  if (indexSignature(previous) === indexSignature(next)) {
    return;
  }
  next.updatedAt = new Date().toISOString();
  atomicWriteText(
    layerConfig(layer).indexPath,
    JSON.stringify(next, null, 2),
    runtimeDirs.workspaceTemp,
  );
};

export const ensureEdgeModelStudioMetaStoreDirs = (): void => {
  ensureRuntimeDirs([
    runtimeDirs.edgeModelStudioMeta,
    runtimeDirs.edgeModelStudioMetaLocal,
    runtimeDirs.edgeModelStudioMetaLocks,
    runtimeDirs.edgeModelStudioMetaLocalLocks,
    runtimeDirs.workspaceTemp,
  ]);
};

const resolveObjectNameForMetaJson = (
  parsed: Record<string, unknown>,
  fileName: string,
): string => {
  const edgeModelId = typeof parsed.edgeModelId === 'string' ? parsed.edgeModelId.trim() : '';
  if (edgeModelId) {
    const model = getEdgeModelById(edgeModelId);
    if (model?.objectName) {
      return model.objectName;
    }
  }
  const stem = fileName.replace(/\.json$/i, '');
  const model = getEdgeModelById(stem);
  return model?.objectName?.trim() ?? '';
};

const readMetaFile = (layer: MetaLayer, fileName: string): EdgeModelStudioMeta | null => {
  const filePath = metaFilePath(layer, fileName);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const { notes: _retiredNotes, ...rest } = parsed;
    const objectName = resolveObjectNameForMetaJson(rest, fileName);
    const migrated = migrateLegacyInterfaceNotesFromStudioMetaJson(objectName, rest);
    const meta = edgeModelStudioMetaSchema.parse(migrated.meta);
    // Legacy interfaceNotes migration runs in memory (and syncs data.help keys); do not rewrite
    // tracked meta files on read — that dirties git on every dev boot until each file is saved once.
    return meta;
  } catch {
    return null;
  }
};

const writeMetaFile = (layer: MetaLayer, fileName: string, meta: EdgeModelStudioMeta): void => {
  atomicWriteText(
    metaFilePath(layer, fileName),
    JSON.stringify(meta, null, 2),
    runtimeDirs.workspaceTemp,
  );
};

const removeMetaFile = (layer: MetaLayer, fileName: string): void => {
  const filePath = metaFilePath(layer, fileName);
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
};

const listLocatedItems = (): LocatedMetaItem[] => {
  const tracked = readLayerIndex('tracked');
  const overlay = readLayerIndex('overlay');
  const seenFiles = new Set(tracked.items.map((item) => item.fileName));
  const seenKeys = new Set(tracked.items.map((item) => item.schemaKey).filter(Boolean));
  const seenIds = new Set(
    tracked.items
      .map((item) => item.edgeModelId)
      .filter((id): id is string => Boolean(id)),
  );
  return [
    ...tracked.items.map((item) => ({ ...item, layer: 'tracked' as const })),
    ...overlay.items
      .filter((item) => (
        !seenFiles.has(item.fileName)
        && (!item.schemaKey || !seenKeys.has(item.schemaKey))
        && (!item.edgeModelId || !seenIds.has(item.edgeModelId))
      ))
      .map((item) => ({ ...item, layer: 'overlay' as const })),
  ];
};

const findItemByEdgeModelId = (
  items: LocatedMetaItem[],
  edgeModelId: string,
): LocatedMetaItem | undefined => (
  items.find((item) => item.edgeModelId === edgeModelId)
);

const findItemBySchemaKey = (
  items: LocatedMetaItem[],
  schemaKey: string,
): LocatedMetaItem | undefined => (
  schemaKey ? items.find((item) => item.schemaKey === schemaKey) : undefined
);

const resolveIdentityForEdgeModelId = (edgeModelId: string): StudioMetaSchemaIdentity | null => {
  const model = getEdgeModelById(edgeModelId);
  if (!model) {
    return null;
  }
  return studioMetaIdentityFromModel(model);
};

const resolveLayerForPersist = (
  identity: StudioMetaSchemaIdentity | null,
  existing?: LocatedMetaItem,
): MetaLayer => {
  if (existing) {
    return existing.layer;
  }
  if (identity && isProductEdgeModelDataSourceId(identity.dataSourceId)) {
    return 'tracked';
  }
  if (!identity) {
    return 'tracked';
  }
  return 'overlay';
};

const isEmptyStudioMeta = (meta: EdgeModelStudioMeta): boolean => (
  meta.tags.length === 0
  && meta.columnMeta.length === 0
  && meta.associationMeta.length === 0
  && Object.keys(meta.extensions).length === 0
);

const mergeStudioMetaInput = (
  primary: EdgeModelStudioMeta,
  fallback: EdgeModelStudioMeta,
): UpsertEdgeModelStudioMetaInput => {
  const primaryStory = readModelStoryFromExtensions(primary.extensions);
  const fallbackStory = readModelStoryFromExtensions(fallback.extensions);
  const story = !isModelStoryEmpty(primaryStory) ? primaryStory : fallbackStory;
  return {
    tags: primary.tags.length > 0 ? primary.tags : fallback.tags,
    columnMeta: primary.columnMeta.length > 0 ? primary.columnMeta : fallback.columnMeta,
    associationMeta: primary.associationMeta.length > 0
      ? primary.associationMeta
      : fallback.associationMeta,
    extensions: {
      ...fallback.extensions,
      ...primary.extensions,
      ...(story ? { [MODEL_STORY_EXTENSION_KEY]: story } : {}),
    },
  };
};

const withLock = <T>(fn: () => T): T => {
  ensureEdgeModelStudioMetaStoreDirs();
  if (!acquireRuntimeLock(runtimeDirs.edgeModelStudioMetaLocks, LOCK_NAME)) {
    throw new Error('Edge model studio metadata store is locked by another process.');
  }
  try {
    return fn();
  } finally {
    releaseRuntimeLock(runtimeDirs.edgeModelStudioMetaLocks, LOCK_NAME);
  }
};

const persistMeta = (args: {
  layer: MetaLayer;
  edgeModelId: string | null;
  schemaKey: string;
  fileName: string;
  meta: EdgeModelStudioMeta;
}): void => {
  writeMetaFile(args.layer, args.fileName, args.meta);
  const index = readLayerIndex(args.layer);
  const withoutSame = index.items.filter((item) => {
    if (item.fileName === args.fileName) {
      return false;
    }
    if (args.edgeModelId && item.edgeModelId === args.edgeModelId) {
      return false;
    }
    if (args.schemaKey && item.schemaKey === args.schemaKey) {
      return false;
    }
    return true;
  });
  writeLayerIndex(args.layer, {
    ...index,
    items: [
      ...withoutSame,
      {
        schemaKey: args.schemaKey,
        edgeModelId: args.edgeModelId,
        fileName: args.fileName,
      },
    ],
  });
};

const removeIndexEntries = (layer: MetaLayer, fileNames: Set<string>, extra?: StudioMetaIndexItem): void => {
  const index = readLayerIndex(layer);
  const kept = index.items.filter((item) => !fileNames.has(item.fileName));
  writeLayerIndex(layer, {
    ...index,
    items: extra && extra.fileName && !fileNames.has(extra.fileName)
      ? [...kept.filter((item) => item.fileName !== extra.fileName), extra]
      : kept,
  });
};

export const getEdgeModelStudioMeta = (edgeModelId: string): EdgeModelStudioMeta => {
  ensureEdgeModelStudioMetaStoreDirs();
  const items = listLocatedItems();
  const identity = resolveIdentityForEdgeModelId(edgeModelId);
  const schemaKey = identity ? studioMetaSchemaKey(identity) : '';
  const entry = findItemByEdgeModelId(items, edgeModelId)
    ?? (schemaKey ? findItemBySchemaKey(items, schemaKey) : undefined);
  if (!entry) {
    return createEmptyEdgeModelStudioMeta(edgeModelId);
  }

  const stored = readMetaFile(entry.layer, entry.fileName);
  if (!stored) {
    return createEmptyEdgeModelStudioMeta(edgeModelId);
  }
  return stored.edgeModelId === edgeModelId
    ? stored
    : { ...stored, edgeModelId };
};

/**
 * Read-only lookup by raw schema identity, with no edgeModelId required - for callers (like the
 * DB Enricher) that need any human-authored notes for a table/column regardless of whether an
 * Edge Model has ever been created over it. Returns null when nothing has been saved.
 */
export const getEdgeModelStudioMetaBySchemaKey = (identity: StudioMetaSchemaIdentity): EdgeModelStudioMeta | null => {
  ensureEdgeModelStudioMetaStoreDirs();
  const entry = findItemBySchemaKey(listLocatedItems(), studioMetaSchemaKey(identity));
  if (!entry) {
    return null;
  }
  return readMetaFile(entry.layer, entry.fileName);
};

export const hasEdgeModelStudioMeta = (edgeModelId: string): boolean => {
  ensureEdgeModelStudioMetaStoreDirs();
  const items = listLocatedItems();
  if (findItemByEdgeModelId(items, edgeModelId)) {
    return true;
  }
  const identity = resolveIdentityForEdgeModelId(edgeModelId);
  if (!identity) {
    return false;
  }
  return Boolean(findItemBySchemaKey(items, studioMetaSchemaKey(identity)));
};

export const upsertEdgeModelStudioMeta = (
  edgeModelId: string,
  input: UpsertEdgeModelStudioMetaInput,
): EdgeModelStudioMeta => withLock(() => {
  const identity = resolveIdentityForEdgeModelId(edgeModelId);
  const objectName = identity?.objectName ?? getEdgeModelById(edgeModelId)?.objectName ?? '';
  const migratedInput = migrateLegacyInterfaceNotesFromStudioMetaInput(objectName, input).input;
  const schemaKey = identity ? studioMetaSchemaKey(identity) : '';
  const items = listLocatedItems();
  const existingEntry = findItemByEdgeModelId(items, edgeModelId)
    ?? (schemaKey ? findItemBySchemaKey(items, schemaKey) : undefined);
  const existing = existingEntry
    ? (readMetaFile(existingEntry.layer, existingEntry.fileName) ?? createEmptyEdgeModelStudioMeta(edgeModelId))
    : createEmptyEdgeModelStudioMeta(edgeModelId);
  const now = new Date().toISOString();
  const next = edgeModelStudioMetaSchema.parse({
    ...existing,
    edgeModelId,
    tags: migratedInput.tags !== undefined
      ? migratedInput.tags.map((tag) => tag.trim()).filter(Boolean)
      : existing.tags,
    columnMeta: migratedInput.columnMeta !== undefined ? migratedInput.columnMeta : existing.columnMeta,
    associationMeta: migratedInput.associationMeta !== undefined
      ? migratedInput.associationMeta
      : existing.associationMeta,
    history: migratedInput.history !== undefined ? migratedInput.history : existing.history,
    extensions: migratedInput.extensions !== undefined
      ? { ...existing.extensions, ...migratedInput.extensions }
      : existing.extensions,
    created_at: existing.created_at || now,
    updated_at: now,
  });

  const fileName = existingEntry?.fileName ?? `${edgeModelId}.json`;
  persistMeta({
    layer: resolveLayerForPersist(identity, existingEntry),
    edgeModelId,
    schemaKey: schemaKey || existingEntry?.schemaKey || '',
    fileName,
    meta: next,
  });
  return next;
});

/** Keep studio-meta for this table after the Edge model row is deleted. */
export const parkEdgeModelStudioMeta = (
  model: Pick<EdgeModelDefinition, 'id' | 'dataSourceId' | 'objectType' | 'objectName'>,
): void => {
  withLock(() => {
    const schemaKey = studioMetaSchemaKey(studioMetaIdentityFromModel(model));
    const items = listLocatedItems();
    const byId = findItemByEdgeModelId(items, model.id);
    const byKey = findItemBySchemaKey(items, schemaKey);
    const drop: LocatedMetaItem[] = [];
    type KeptMeta = { item: LocatedMetaItem; meta: EdgeModelStudioMeta };

    const consider = (
      current: KeptMeta | null,
      entry: LocatedMetaItem | undefined,
    ): KeptMeta | null => {
      if (!entry) {
        return current;
      }
      const meta = readMetaFile(entry.layer, entry.fileName);
      if (!meta || isEmptyStudioMeta(meta)) {
        drop.push(entry);
        return current;
      }
      if (!current) {
        return { item: entry, meta };
      }
      const next: KeptMeta = {
        item: current.item,
        meta: edgeModelStudioMetaSchema.parse({
          ...current.meta,
          ...mergeStudioMetaInput(current.meta, meta),
          edgeModelId: current.meta.edgeModelId,
          updated_at: new Date().toISOString(),
        }),
      };
      if (entry.fileName !== next.item.fileName || entry.layer !== next.item.layer) {
        drop.push(entry);
      }
      return next;
    };

    let keep = consider(null, byKey);
    if (byId && (byId.fileName !== byKey?.fileName || byId.layer !== byKey?.layer)) {
      keep = consider(keep, byId);
    }

    for (const entry of drop) {
      removeMetaFile(entry.layer, entry.fileName);
    }

    const dropNamesByLayer = {
      tracked: new Set(drop.filter((item) => item.layer === 'tracked').map((item) => item.fileName)),
      overlay: new Set(drop.filter((item) => item.layer === 'overlay').map((item) => item.fileName)),
    };

    if (!keep) {
      removeIndexEntries('tracked', dropNamesByLayer.tracked);
      removeIndexEntries('overlay', dropNamesByLayer.overlay);
      return;
    }

    writeMetaFile(keep.item.layer, keep.item.fileName, keep.meta);
    const keptEntry: StudioMetaIndexItem = {
      schemaKey,
      edgeModelId: null,
      fileName: keep.item.fileName,
    };
    removeIndexEntries(
      keep.item.layer,
      dropNamesByLayer[keep.item.layer],
      keptEntry,
    );
    const otherLayer: MetaLayer = keep.item.layer === 'tracked' ? 'overlay' : 'tracked';
    removeIndexEntries(otherLayer, dropNamesByLayer[otherLayer]);
  });
};

/** Point parked or duplicate studio-meta at the live Edge model for this table. */
export const bindEdgeModelStudioMeta = (
  model: Pick<EdgeModelDefinition, 'id' | 'dataSourceId' | 'objectType' | 'objectName'>,
): void => {
  withLock(() => {
    const schemaKey = studioMetaSchemaKey(studioMetaIdentityFromModel(model));
    const items = listLocatedItems();
    const byKey = findItemBySchemaKey(items, schemaKey);
    const byId = findItemByEdgeModelId(items, model.id);
    if (!byKey && !byId) {
      return;
    }
    if (
      byId
      && byId.schemaKey === schemaKey
      && (!byKey || (byKey.fileName === byId.fileName && byKey.layer === byId.layer))
    ) {
      return;
    }

    if (byKey && byId && (byKey.fileName !== byId.fileName || byKey.layer !== byId.layer)) {
      const live = readMetaFile(byId.layer, byId.fileName) ?? createEmptyEdgeModelStudioMeta(model.id);
      const parked = readMetaFile(byKey.layer, byKey.fileName) ?? createEmptyEdgeModelStudioMeta(model.id);
      const mergedInput = mergeStudioMetaInput(live, parked);
      const now = new Date().toISOString();
      const merged = edgeModelStudioMetaSchema.parse({
        ...live,
        ...mergedInput,
        edgeModelId: model.id,
        created_at: live.created_at || parked.created_at || now,
        updated_at: now,
      });
      writeMetaFile(byId.layer, byId.fileName, merged);
      removeMetaFile(byKey.layer, byKey.fileName);
      removeIndexEntries(byId.layer, new Set(), {
        schemaKey,
        edgeModelId: model.id,
        fileName: byId.fileName,
      });
      if (byKey.layer !== byId.layer) {
        removeIndexEntries(byKey.layer, new Set([byKey.fileName]));
      } else {
        removeIndexEntries(byId.layer, new Set([byKey.fileName]), {
          schemaKey,
          edgeModelId: model.id,
          fileName: byId.fileName,
        });
      }
      return;
    }

    const entry = byId ?? byKey;
    if (!entry) {
      return;
    }
    const meta = readMetaFile(entry.layer, entry.fileName);
    if (!meta) {
      return;
    }
    writeMetaFile(entry.layer, entry.fileName, { ...meta, edgeModelId: model.id });
    const index = readLayerIndex(entry.layer);
    writeLayerIndex(entry.layer, {
      ...index,
      items: index.items.map((item) => (
        item.fileName === entry.fileName
          ? { schemaKey, edgeModelId: model.id, fileName: entry.fileName }
          : item
      )),
    });
  });
};

/** Merge duplicate studio-meta into the kept model, then drop the duplicate file. */
export const retargetEdgeModelStudioMeta = (fromId: string, toId: string): void => {
  if (fromId === toId) {
    return;
  }
  withLock(() => {
    const items = listLocatedItems();
    const toIdentity = resolveIdentityForEdgeModelId(toId);
    const schemaKey = toIdentity ? studioMetaSchemaKey(toIdentity) : '';
    const fromEntry = findItemByEdgeModelId(items, fromId)
      ?? (schemaKey ? findItemBySchemaKey(items, schemaKey) : undefined);
    const toEntry = findItemByEdgeModelId(items, toId);
    if (!fromEntry && !toEntry) {
      return;
    }
    if (fromEntry && toEntry && fromEntry.fileName === toEntry.fileName && fromEntry.layer === toEntry.layer) {
      const index = readLayerIndex(toEntry.layer);
      writeLayerIndex(toEntry.layer, {
        ...index,
        items: index.items.map((item) => (
          item.fileName === toEntry.fileName
            ? { ...item, schemaKey: schemaKey || item.schemaKey, edgeModelId: toId }
            : item
        )),
      });
      return;
    }

    const fromMeta = fromEntry
      ? (readMetaFile(fromEntry.layer, fromEntry.fileName) ?? createEmptyEdgeModelStudioMeta(fromId))
      : createEmptyEdgeModelStudioMeta(fromId);
    const toMeta = toEntry
      ? (readMetaFile(toEntry.layer, toEntry.fileName) ?? createEmptyEdgeModelStudioMeta(toId))
      : createEmptyEdgeModelStudioMeta(toId);
    const mergedInput = mergeStudioMetaInput(toMeta, fromMeta);
    const now = new Date().toISOString();
    const merged = edgeModelStudioMetaSchema.parse({
      ...toMeta,
      ...mergedInput,
      edgeModelId: toId,
      created_at: toMeta.created_at || fromMeta.created_at || now,
      updated_at: now,
    });
    const targetLayer = toEntry?.layer
      ?? fromEntry?.layer
      ?? resolveLayerForPersist(toIdentity);
    const fileName = toEntry?.fileName ?? fromEntry?.fileName ?? `${toId}.json`;
    writeMetaFile(targetLayer, fileName, merged);
    if (fromEntry && (fromEntry.fileName !== fileName || fromEntry.layer !== targetLayer)) {
      removeMetaFile(fromEntry.layer, fromEntry.fileName);
    }
    persistMeta({
      layer: targetLayer,
      edgeModelId: toId,
      schemaKey: schemaKey || fromEntry?.schemaKey || '',
      fileName,
      meta: merged,
    });
    if (fromEntry && fromEntry.layer !== targetLayer) {
      removeIndexEntries(fromEntry.layer, new Set([fromEntry.fileName]));
    }
  });
};

export const deleteEdgeModelStudioMeta = (edgeModelId: string): boolean => withLock(() => {
  const items = listLocatedItems();
  const identity = resolveIdentityForEdgeModelId(edgeModelId);
  const schemaKey = identity ? studioMetaSchemaKey(identity) : '';
  const entry = findItemByEdgeModelId(items, edgeModelId)
    ?? (schemaKey ? findItemBySchemaKey(items, schemaKey) : undefined);
  if (!entry) {
    return false;
  }

  removeMetaFile(entry.layer, entry.fileName);
  removeIndexEntries(entry.layer, new Set([entry.fileName]));
  return true;
});
