import { createDbBatchQueue, type DbBatchQueue } from '../../../core/logging/DbBatchQueue';
import { DEFAULT_DB_BATCH_SETTINGS, normalizeDbBatchSettings } from '../../../core/logging/logPersistenceConfig';
import type { ComponentUsageCatalogEntry } from '../../../shared/api/contracts/component-usage/catalog';
import type { ComponentUsageHitKind } from '../../../shared/api/contracts/component-usage/hit';
import {
  COMPONENT_USAGE_SUMMARY_RETENTION_DAYS,
} from '../../../shared/lib/componentUsageRetention';
import {
  computeWindowedHitCount,
} from '../../../shared/lib/componentUsageWindowHits';
import { Op } from 'sequelize';
import {
  getComponentUsageSummaryModel,
} from '../../domain/component-usage/componentUsageSequelizeModels';

type ComponentUsageDelta = {
  componentName: string;
  kind: ComponentUsageHitKind;
  delta: number;
  lastHitAt: Date;
};

const coalesceMap = new Map<string, ComponentUsageDelta>();

let batcher: DbBatchQueue<ComponentUsageDelta> | null = null;
let coalesceTimer: ReturnType<typeof setInterval> | null = null;
let pruneTimer: ReturnType<typeof setInterval> | null = null;

const COMPONENT_USAGE_PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const COMPONENT_USAGE_PRUNE_BOOT_DELAY_MS = 60_000;

const coalesceKey = (componentName: string, kind: ComponentUsageHitKind): string => `${kind}\0${componentName}`;

const drainCoalesceIntoQueue = (): void => {
  if (!batcher || coalesceMap.size === 0) {
    return;
  }
  for (const delta of coalesceMap.values()) {
    batcher.enqueue(delta);
  }
  coalesceMap.clear();
};

const upsertUsageDelta = async (delta: ComponentUsageDelta): Promise<void> => {
  const Model = getComponentUsageSummaryModel();
  const now = new Date();
  const [row, created] = await Model.findOrCreate({
    where: {
      componentName: delta.componentName,
      kind: delta.kind,
    },
    defaults: {
      hitCount: delta.delta,
      lastHitAt: delta.lastHitAt,
      createdAt: now,
      updatedAt: now,
      createdBy: null,
      updatedBy: null,
    },
  });

  if (created) {
    return;
  }

  const previousLastHit = row.lastHitAt instanceof Date ? row.lastHitAt : new Date(row.lastHitAt);
  const nextLastHit = delta.lastHitAt > previousLastHit ? delta.lastHitAt : previousLastHit;
  const previousCount = Number(row.hitCount) || 0;

  await row.update({
    hitCount: previousCount + delta.delta,
    lastHitAt: nextLastHit,
    updatedAt: now,
  });
};

export const initComponentUsagePersistence = (): void => {
  if (batcher) {
    return;
  }

  const batch = normalizeDbBatchSettings({
    batchSize: DEFAULT_DB_BATCH_SETTINGS.batchSize,
    flushIntervalMs: 500,
    maxQueueSize: DEFAULT_DB_BATCH_SETTINGS.maxQueueSize,
  });

  batcher = createDbBatchQueue<ComponentUsageDelta>({
    batchSize: batch.batchSize,
    flushIntervalMs: batch.flushIntervalMs,
    maxQueueSize: batch.maxQueueSize,
    errorLabel: 'ComponentUsagePersistence',
    insertBatch: async (entries) => {
      for (const entry of entries) {
        await upsertUsageDelta(entry);
      }
    },
  });
  batcher.start();

  coalesceTimer = setInterval(() => {
    drainCoalesceIntoQueue();
  }, 250);
  coalesceTimer.unref?.();

  const runPrune = (): void => {
    void pruneStaleComponentUsageSummaries().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[AppEndO] Component usage summary prune failed: ${message}`);
    });
  };
  setTimeout(runPrune, COMPONENT_USAGE_PRUNE_BOOT_DELAY_MS).unref?.();
  pruneTimer = setInterval(runPrune, COMPONENT_USAGE_PRUNE_INTERVAL_MS);
  pruneTimer.unref?.();
};

export const shutdownComponentUsagePersistence = async (): Promise<void> => {
  if (coalesceTimer) {
    clearInterval(coalesceTimer);
    coalesceTimer = null;
  }
  if (pruneTimer) {
    clearInterval(pruneTimer);
    pruneTimer = null;
  }
  drainCoalesceIntoQueue();
  if (batcher) {
    await batcher.shutdown();
    batcher = null;
  }
  coalesceMap.clear();
};

export const flushComponentUsagePersistence = async (): Promise<void> => {
  drainCoalesceIntoQueue();
  await batcher?.flush();
};

export const recordComponentUsageHit = (input: {
  componentName: string;
  kind: ComponentUsageHitKind;
}): void => {
  const componentName = input.componentName.trim();
  if (!componentName || !batcher) {
    return;
  }

  const key = coalesceKey(componentName, input.kind);
  const now = new Date();
  const existing = coalesceMap.get(key);
  if (existing) {
    existing.delta += 1;
    existing.lastHitAt = now;
    return;
  }

  coalesceMap.set(key, {
    componentName,
    kind: input.kind,
    delta: 1,
    lastHitAt: now,
  });
};

export const lookupComponentUsageLastHits = async (
  componentNames: readonly string[],
  kind: ComponentUsageHitKind,
): Promise<Map<string, string | null>> => {
  const uniqueNames = [...new Set(componentNames.map((name) => name.trim()).filter(Boolean))];
  const result = new Map<string, string | null>();
  for (const name of uniqueNames) {
    result.set(name, null);
  }
  if (uniqueNames.length === 0) {
    return result;
  }

  const Model = getComponentUsageSummaryModel();
  const rows = await Model.findAll({
    where: {
      kind,
      componentName: uniqueNames,
    },
    attributes: ['componentName', 'lastHitAt'],
  });

  for (const row of rows) {
    const lastHit = row.lastHitAt instanceof Date ? row.lastHitAt : new Date(row.lastHitAt);
    result.set(row.componentName, lastHit.toISOString());
  }

  return result;
};

const mapUsageSummaryRow = (
  row: {
    componentName: string;
    kind: string;
    hitCount: number | bigint;
    lastHitAt: Date;
  },
  nowMs: number,
): ComponentUsageCatalogEntry => {
  const lastHit = row.lastHitAt instanceof Date ? row.lastHitAt : new Date(row.lastHitAt);
  const hitCount = Number(row.hitCount) || 0;
  const lastHitAt = Number.isNaN(lastHit.getTime()) ? null : lastHit.toISOString();
  return {
    componentName: row.componentName,
    kind: row.kind as ComponentUsageHitKind,
    lastHitAt,
    hitCount,
    hits30d: computeWindowedHitCount(hitCount, lastHit, 30, nowMs),
    hits90d: computeWindowedHitCount(hitCount, lastHit, 90, nowMs),
    hits365d: computeWindowedHitCount(hitCount, lastHit, 365, nowMs),
  };
};

export const pruneStaleComponentUsageSummaries = async (
  retentionDays: number = COMPONENT_USAGE_SUMMARY_RETENTION_DAYS,
): Promise<number> => {
  if (retentionDays < 1) {
    return 0;
  }
  const Model = getComponentUsageSummaryModel();
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
  return Model.destroy({
    where: {
      lastHitAt: { [Op.lt]: cutoff },
    },
  });
};

export const listComponentUsageCatalogEntries = async (
  kind: ComponentUsageHitKind,
): Promise<ComponentUsageCatalogEntry[]> => {
  const Model = getComponentUsageSummaryModel();
  const nowMs = Date.now();
  const rows = await Model.findAll({
    where: { kind },
    attributes: ['componentName', 'kind', 'hitCount', 'lastHitAt'],
    order: [['componentName', 'ASC']],
  });
  return rows.map((row) => mapUsageSummaryRow(row, nowMs));
};
