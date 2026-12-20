import { aiManager } from '../../../core/ai/AiManager';
import type { AiSettings } from '../../../shared/api/contracts/ai/types';
import type {
  DbEnrichmentEstimate,
  DbEnrichmentModelUsage,
  DbEnrichmentRun,
  DbEnrichmentSettings,
  EstimateDbEnrichmentInput,
} from '../../../shared/api/contracts/db-enrichment';
import type { DbEnrichmentItem } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import { buildModelLadder, costOf, modelPrice } from './dbEnrichmentModelRouting';

/**
 * #112 Phase 2 — what a run would cost before it starts. Counts come from the knowledge store
 * (what the last harvest found and what still needs a description); tokens and time come from this
 * data source's earlier runs when there are any, else from the settings' estimate figures.
 */

type Work = { tables: number; definitions: number; columns: number; modelCalls: number; inputTokens: number; outputTokens: number };

const DEFINITION_TYPES = new Set(['VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER']);

/** The work the describe stage would do, from the stored items. */
export const countDescribeWork = (input: {
  items: DbEnrichmentItem[];
  settings: DbEnrichmentSettings;
  mode: 'incremental' | 'full';
  tables?: string[];
  needsDescription: (item: DbEnrichmentItem, mode: 'incremental' | 'full') => boolean;
}): Work => {
  const { settings, mode } = input;
  const figures = settings.estimate;
  const scope = input.tables ? new Set(input.tables) : null;
  const describable = new Set(['TABLE', 'VIEW', ...(settings.describe.describeRoutines ? ['PROCEDURE', 'FUNCTION', 'TRIGGER'] : [])]);
  const byObject = new Map<string, DbEnrichmentItem[]>();
  for (const item of input.items) {
    const key = `${item.objectType}:${item.objectName}`;
    const list = byObject.get(key) ?? [];
    list.push(item);
    byObject.set(key, list);
  }
  const work: Work = { tables: 0, definitions: 0, columns: 0, modelCalls: 0, inputTokens: 0, outputTokens: 0 };
  for (const items of byObject.values()) {
    const objectItem = items.find((item) => item.itemKind === 'OBJECT');
    if (!objectItem || !describable.has(objectItem.objectType) || objectItem.status === 'out-of-scope') continue;
    if (scope && !scope.has(objectItem.objectName)) continue;
    const wanted = items.filter((item) => item.itemKind !== 'RELATION' && input.needsDescription(item, mode));
    if (wanted.length === 0) continue;
    const definition = typeof objectItem.details.definition === 'string' ? objectItem.details.definition : '';
    if (DEFINITION_TYPES.has(objectItem.objectType) && definition) {
      work.definitions += 1;
      work.modelCalls += 1;
      work.inputTokens += figures.promptTokensPerCall + Math.ceil(Math.min(definition.length, settings.describe.maxDefinitionChars) / figures.charsPerToken);
      work.outputTokens += figures.outputTokensPerDefinition;
      continue;
    }
    const columns = wanted.filter((item) => item.itemKind === 'COLUMN').length;
    const batches = Math.max(1, Math.ceil(columns / settings.describe.columnBatchSize));
    const calls = batches * settings.describe.selfConsistencyPasses;
    work.tables += 1;
    work.columns += columns;
    work.modelCalls += calls;
    work.inputTokens += calls * figures.promptTokensPerCall + settings.describe.selfConsistencyPasses * columns * figures.inputTokensPerColumn;
    work.outputTokens += settings.describe.selfConsistencyPasses * columns * figures.outputTokensPerColumn;
  }
  return work;
};

/** Average use per described object over earlier runs that called a model. */
export const historyPerObject = (runs: DbEnrichmentRun[], limit: number): {
  calls: number; inputTokens: number; outputTokens: number; seconds: number;
} | null => {
  const used = runs
    .filter((run) => (run.status === 'completed' || run.status === 'paused') && run.tablesProcessed > 0 && run.usage.length > 0)
    .slice(0, limit);
  if (used.length === 0) return null;
  const sum = (pick: (usage: DbEnrichmentModelUsage) => number) => used.reduce((total, run) => total + run.usage.reduce((inner, row) => inner + pick(row), 0), 0);
  const objects = used.reduce((total, run) => total + run.tablesProcessed, 0);
  const seconds = used.reduce((total, run) => {
    const started = run.startedAt ? Date.parse(run.startedAt) : NaN;
    const finished = run.finishedAt ? Date.parse(run.finishedAt) : NaN;
    return total + (Number.isFinite(started) && Number.isFinite(finished) ? Math.max(0, finished - started) / 1000 : 0);
  }, 0);
  return {
    calls: sum((row) => row.calls) / objects,
    inputTokens: sum((row) => row.inputTokens) / objects,
    outputTokens: sum((row) => row.outputTokens) / objects,
    seconds: seconds / objects,
  };
};

export const estimateDbEnrichmentRun = (input: {
  request: EstimateDbEnrichmentInput;
  settings: DbEnrichmentSettings;
  /** The model a run would use on its own; null when none is available. */
  modelId: string | null;
  items: DbEnrichmentItem[];
  /** Tables and views the data source lists, for a source that was never harvested. */
  catalogObjects: number;
  runs: DbEnrichmentRun[];
  needsDescription: (item: DbEnrichmentItem, mode: 'incremental' | 'full') => boolean;
  aiSettings?: AiSettings | null;
}): DbEnrichmentEstimate => {
  const { settings, request } = input;
  const aiSettings = input.aiSettings === undefined ? aiManager.getSettings() : input.aiSettings;
  const mode = request.mode ?? 'incremental';
  const tables = request.scope === 'TABLES' ? request.tables : undefined;
  const harvested = input.items.some((item) => item.itemKind === 'OBJECT');
  const figures = settings.estimate;

  let work: Work;
  if (harvested) {
    work = countDescribeWork({ items: input.items, settings, mode, tables, needsDescription: input.needsDescription });
  } else {
    const objects = tables ? tables.length : input.catalogObjects;
    const columns = objects * figures.columnsPerUnharvestedTable;
    const calls = objects * Math.max(1, Math.ceil(figures.columnsPerUnharvestedTable / settings.describe.columnBatchSize)) * settings.describe.selfConsistencyPasses;
    work = {
      tables: objects,
      definitions: 0,
      columns,
      modelCalls: calls,
      inputTokens: calls * figures.promptTokensPerCall + settings.describe.selfConsistencyPasses * columns * figures.inputTokensPerColumn,
      outputTokens: settings.describe.selfConsistencyPasses * columns * figures.outputTokensPerColumn,
    };
  }
  const objects = work.tables + work.definitions;

  const history = harvested && figures.historyRuns > 0 ? historyPerObject(input.runs, figures.historyRuns) : null;
  const ladder = input.modelId
    ? buildModelLadder({ aiSettings, settings, modelId: input.modelId, requested: Boolean(request.modelId) })
    : [];
  const noModel = ladder.length === 0;
  const modelCalls = noModel ? 0 : Math.round(history ? history.calls * objects : work.modelCalls);
  const inputTokens = noModel ? 0 : Math.round(history ? history.inputTokens * objects : work.inputTokens);
  const outputTokens = noModel ? 0 : Math.round(history ? history.outputTokens * objects : work.outputTokens);
  const seconds = Math.round(history ? history.seconds * objects : modelCalls * figures.secondsPerModelCall);

  const first = ladder[0] ? modelPrice(aiSettings, ladder[0]) : null;
  const prices = ladder.map((id) => modelPrice(aiSettings, id)).filter((price) => price.priced);
  const dearest = prices.reduce<ReturnType<typeof modelPrice> | null>((best, price) => (
    !best || price.inputPerMillion + price.outputPerMillion > best.inputPerMillion + best.outputPerMillion ? price : best
  ), null);
  return {
    objects,
    tables: work.tables,
    definitions: work.definitions,
    columns: work.columns,
    modelCalls,
    inputTokens,
    outputTokens,
    modelId: ladder[0] ?? null,
    upgradeModelId: ladder.length > 1 ? ladder[ladder.length - 1] : null,
    cost: noModel ? 0 : first?.priced ? costOf(first, inputTokens, outputTokens) : null,
    costMax: noModel ? 0 : dearest ? costOf(dearest, inputTokens, outputTokens) : null,
    currency: first?.currency ?? dearest?.currency ?? 'USD',
    seconds,
    basis: history ? 'history' : 'settings',
    harvested,
  };
};
