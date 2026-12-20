import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiSettings } from '../../../../shared/api/contracts/ai/types';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentRun,
  type DbEnrichmentSettings,
} from '../../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { HarvestedObject } from '../dbEnrichmentHarvest';
import { buildModelLadder, costOf, modelPrice, rankEnrichmentModels } from '../dbEnrichmentModelRouting';
import { countDescribeWork, estimateDbEnrichmentRun, historyPerObject } from '../dbEnrichmentEstimate';
import { DbEnrichmentProbeRunner } from '../dbEnrichmentProbe';
import { describeFromDefinition, type DefinitionAnswer, type DefinitionDescribeContext } from '../dbEnrichmentDefinitionDescribe';
import { reachedRunLimit } from '../dbEnrichmentService';

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemsForObject: vi.fn().mockResolvedValue([]),
  updateItemMeaning: vi.fn().mockResolvedValue(true),
  patchItemDetails: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../domain/ai/aiUsageRepository', () => ({ groupAiUsageByRunAndModel: vi.fn().mockResolvedValue([]) }));

const settings: DbEnrichmentSettings = DEFAULT_DB_ENRICHMENT_SETTINGS;

const model = (id: string, price?: [number, number], extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  provider: 'openai',
  modelId: id,
  enabled: true,
  capabilities: { chat: true },
  ...(price ? { pricing: { inputPerMillion: price[0], outputPerMillion: price[1], currency: 'USD' } } : {}),
  ...extra,
});

const aiSettings = (models: ReturnType<typeof model>[]): AiSettings => (
  { enabled: true, defaultModelId: models[0]?.id ?? '', models } as unknown as AiSettings
);

describe('#112 Phase 2 — model routing', () => {
  const ai = aiSettings([
    model('pro', [15, 60]),
    model('no-price'),
    model('mini', [0.15, 0.6]),
    model('off', [0.01, 0.01], { enabled: false }),
    model('embed', [0.01, 0.01], { capabilities: { chat: false } }),
    model('mid', [2, 8]),
  ]);

  it('orders enabled chat models by price, a model without a price after the priced ones', () => {
    expect(rankEnrichmentModels(ai, []).map((entry) => entry.id)).toEqual(['mini', 'mid', 'pro', 'no-price']);
  });

  it('keeps to the allow list', () => {
    expect(rankEnrichmentModels(ai, ['pro', 'mini']).map((entry) => entry.id)).toEqual(['mini', 'pro']);
  });

  it('climbs the ranked models, unless the operator chose one or the strategy is single', () => {
    expect(buildModelLadder({ aiSettings: ai, settings, modelId: 'pro', requested: false })).toEqual(['mini', 'mid', 'pro', 'no-price']);
    expect(buildModelLadder({ aiSettings: ai, settings, modelId: 'pro', requested: true })).toEqual(['pro']);
    const single = { ...settings, routing: { ...settings.routing, strategy: 'single' as const } };
    expect(buildModelLadder({ aiSettings: ai, settings: single, modelId: 'pro', requested: false })).toEqual(['pro']);
  });

  it('prices tokens per million', () => {
    expect(costOf(modelPrice(ai, 'mini'), 1_000_000, 1_000_000)).toBeCloseTo(0.75);
    expect(modelPrice(ai, 'no-price').priced).toBe(false);
  });
});

describe('#112 Phase 2 — run limits', () => {
  const usage = [{ modelId: 'mini', calls: 4, inputTokens: 800, outputTokens: 200, cost: 0.02, currency: 'USD' }];

  it('reports the first limit reached', () => {
    expect(reachedRunLimit(null, 10_000_000, usage)).toBeNull();
    expect(reachedRunLimit({ maxTokens: null, maxCost: null, maxMinutes: 1 }, 61_000, usage)).toBe('time');
    expect(reachedRunLimit({ maxTokens: 1000, maxCost: null, maxMinutes: null }, 0, usage)).toBe('tokens');
    expect(reachedRunLimit({ maxTokens: 1001, maxCost: 0.02, maxMinutes: null }, 0, usage)).toBe('cost');
    expect(reachedRunLimit({ maxTokens: 5000, maxCost: 1, maxMinutes: 10 }, 0, usage)).toBeNull();
  });
});

const item = (patch: Partial<DbEnrichmentItem> & Pick<DbEnrichmentItem, 'itemKind' | 'objectName'>): DbEnrichmentItem => ({
  id: 1,
  dataSourceId: 'ds', objectType: 'TABLE', itemName: '', description: null, details: {}, evidence: [], confidence: null,
  confidenceBasis: null, status: 'pending', importance: 0.5, definitionHash: 'h', staleSince: null, lastRunId: null, updatedAt: null,
  ...patch,
});

const needsDescription = (entry: DbEnrichmentItem) => entry.status === 'pending';

describe('#112 Phase 2 — estimate', () => {
  const items: DbEnrichmentItem[] = [
    item({ itemKind: 'OBJECT', objectName: 'orders' }),
    ...Array.from({ length: 12 }, (_, index) => item({ itemKind: 'COLUMN', objectName: 'orders', itemName: `c${index}` })),
    item({ itemKind: 'COLUMN', objectName: 'orders', itemName: 'id', status: 'inferred' }),
    item({ itemKind: 'OBJECT', objectName: 'done', status: 'inferred' }),
    item({ itemKind: 'OBJECT', objectName: 'tmp_x', status: 'out-of-scope' }),
    item({ itemKind: 'COLUMN', objectName: 'tmp_x', itemName: 'a' }),
    item({ itemKind: 'OBJECT', objectType: 'VIEW', objectName: 'v_orders', details: { definition: 'x'.repeat(4000) } }),
  ];

  it('counts what still needs a description, batches and passes', () => {
    const work = countDescribeWork({ items, settings, mode: 'incremental', needsDescription });
    // orders: 12 columns → 2 batches × 2 passes; v_orders: one call from its definition.
    expect(work).toMatchObject({ tables: 1, definitions: 1, columns: 12, modelCalls: 5 });
    const figures = settings.estimate;
    expect(work.inputTokens).toBe(4 * figures.promptTokensPerCall + 2 * 12 * figures.inputTokensPerColumn + figures.promptTokensPerCall + 1000);
    expect(work.outputTokens).toBe(2 * 12 * figures.outputTokensPerColumn + figures.outputTokensPerDefinition);
  });

  it('keeps to the tables named', () => {
    expect(countDescribeWork({ items, settings, mode: 'incremental', tables: ['v_orders'], needsDescription })).toMatchObject({ tables: 0, definitions: 1 });
  });

  it('prices the first model and the dearest one as the upper bound', () => {
    const ai = aiSettings([model('pro', [10, 40]), model('mini', [1, 2])]);
    const estimate = estimateDbEnrichmentRun({
      request: { dataSourceId: 'ds' }, settings, modelId: 'pro', items, catalogObjects: 0, runs: [], needsDescription, aiSettings: ai,
    });
    expect(estimate).toMatchObject({ objects: 2, modelCalls: 5, modelId: 'mini', upgradeModelId: 'pro', basis: 'settings', harvested: true, currency: 'USD' });
    expect(estimate.cost).toBeCloseTo((estimate.inputTokens * 1 + estimate.outputTokens * 2) / 1_000_000);
    expect(estimate.costMax).toBeCloseTo((estimate.inputTokens * 10 + estimate.outputTokens * 40) / 1_000_000);
    expect(estimate.seconds).toBe(5 * settings.estimate.secondsPerModelCall);
  });

  it('learns from earlier runs when there are any', () => {
    const run = (patch: Partial<DbEnrichmentRun>): DbEnrichmentRun => ({
      id: 1, dataSourceId: 'ds', scope: 'FULL', mode: 'incremental', status: 'completed', stage: 'finish', jobId: null, modelId: 'mini',
      tablesTotal: 10, tablesProcessed: 10, columnsResolved: 0, columnsAmbiguous: 0, questionsCreated: 0, overallConfidence: null,
      resourceStatus: [], progressLog: [], errorMessage: null, limits: null, pauseReason: null, resumedFromRunId: null, resumedByRunId: null,
      usage: [{ modelId: 'mini', calls: 30, inputTokens: 20_000, outputTokens: 5_000, cost: 0.1, currency: 'USD' }],
      startedAt: '2026-12-01T10:00:00.000Z', finishedAt: '2026-12-01T10:01:40.000Z', createdAt: null,
      ...patch,
    });
    expect(historyPerObject([run({}), run({ status: 'failed' })], 5)).toEqual({ calls: 3, inputTokens: 2000, outputTokens: 500, seconds: 10 });
    const ai = aiSettings([model('mini', [1, 2])]);
    const estimate = estimateDbEnrichmentRun({
      request: { dataSourceId: 'ds' }, settings, modelId: 'mini', items, catalogObjects: 0, runs: [run({})], needsDescription, aiSettings: ai,
    });
    expect(estimate).toMatchObject({ basis: 'history', modelCalls: 6, inputTokens: 4000, outputTokens: 1000, seconds: 20 });
  });

  it('guesses from the catalog before the first harvest, and costs nothing without a model', () => {
    const estimate = estimateDbEnrichmentRun({
      request: { dataSourceId: 'ds' }, settings, modelId: null, items: [], catalogObjects: 3, runs: [], needsDescription, aiSettings: aiSettings([]),
    });
    expect(estimate).toMatchObject({ harvested: false, objects: 3, columns: 3 * settings.estimate.columnsPerUnharvestedTable, modelCalls: 0, cost: 0, modelId: null });
  });
});

describe('#112 Phase 2 — routing a definition between models', () => {
  const orders: HarvestedObject = {
    objectType: 'TABLE', objectName: 'orders', columns: [], parameters: [], relations: [], definition: null, parentObject: null, rowCount: 1,
    comment: null, columnComments: new Map(), dependsOn: [], usedBy: [], incomingReferences: 0, queryExecutions: 0, importance: 0.5, outOfScope: false,
    definitionHash: 'h', changed: true, missingProfile: false,
  };
  const view: HarvestedObject = { ...orders, objectType: 'VIEW', objectName: 'v_open', definition: 'CREATE VIEW v_open AS SELECT id FROM orders WHERE state = 1' };
  const objectsByName = new Map<string, HarvestedObject>([['orders', orders], ['v_open', view]]);
  const step = (modelId: string) => ({ modelId }) as DefinitionDescribeContext['ladder'][number];
  const grounded: DefinitionAnswer = { summary: 'Open orders.', objectsMentioned: ['orders'] };
  const ungrounded: DefinitionAnswer = { summary: 'Open orders.', objectsMentioned: ['order_archive'] };
  const makeContext = (answers: Record<string, DefinitionAnswer | null>, routing: Partial<DbEnrichmentSettings['routing']> = {}): DefinitionDescribeContext => ({
    dataSourceId: 'ds', runId: 1, sourceType: 'SQL Server', ladder: [step('cheap'), step('strong')],
    settings: { ...settings, routing: { ...settings.routing, ...routing } }, mode: 'incremental',
    objectsByName, purposeByName: new Map(),
    probes: new DbEnrichmentProbeRunner(vi.fn().mockResolvedValue({ data: [] }) as unknown as EdgeDbQueryFn, { dataSourceId: 'ds' }, { ...settings.probes, enabled: false }),
    needsDescription, emit: vi.fn().mockResolvedValue(undefined),
    ask: vi.fn(async (_system: string, _content: string, route: DefinitionDescribeContext['ladder'][number]) => answers[route.modelId] ?? null),
  });
  const askedModels = (ctx: DefinitionDescribeContext) => vi.mocked(ctx.ask!).mock.calls.map(([, , route]) => route.modelId);

  beforeEach(() => {
    vi.mocked(itemRepository.updateItemMeaning).mockClear();
    vi.mocked(itemRepository.listItemsForObject).mockResolvedValue([item({ itemKind: 'OBJECT', objectType: 'VIEW', objectName: 'v_open' })]);
  });

  it('stays on the cheap model when its answer passes', async () => {
    const ctx = makeContext({ cheap: grounded, strong: grounded });
    expect((await describeFromDefinition(ctx, view)).grounded).toBe(true);
    expect(askedModels(ctx)).toEqual(['cheap']);
  });

  it('asks the next model when the answer names objects that do not exist, and keeps the better answer', async () => {
    const ctx = makeContext({ cheap: ungrounded, strong: grounded });
    expect((await describeFromDefinition(ctx, view)).grounded).toBe(true);
    expect(askedModels(ctx)).toEqual(['cheap', 'strong']);
  });

  it('asks the next model when there is no usable answer', async () => {
    const ctx = makeContext({ cheap: null, strong: grounded });
    expect((await describeFromDefinition(ctx, view)).described).toBe(true);
    expect(askedModels(ctx)).toEqual(['cheap', 'strong']);
  });

  it('does not climb when the settings say not to', async () => {
    const ctx = makeContext({ cheap: ungrounded, strong: grounded }, { upgradeOnUngrounded: false });
    expect((await describeFromDefinition(ctx, view)).grounded).toBe(false);
    expect(askedModels(ctx)).toEqual(['cheap']);
  });

  it('starts a long definition on the next model', async () => {
    const ctx = makeContext({ cheap: grounded, strong: grounded }, { heavyDefinitionChars: 20 });
    await describeFromDefinition(ctx, view);
    expect(askedModels(ctx)).toEqual(['strong']);
  });
});
