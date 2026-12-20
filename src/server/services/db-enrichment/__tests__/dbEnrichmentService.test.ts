import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiSettings } from '../../../../shared/api/contracts/ai/types';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentSettings } from '../../../../shared/api/contracts/db-enrichment';
import { HttpError } from '../../../errors/HttpError';
import { aiManager } from '../../../../core/ai/AiManager';
import type { DataSourcesService } from '../../data-sources.service';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as dbEnrichmentRepository from '../../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import { getEdgeModelStudioMetaBySchemaKey } from '../../data-api/edgeModelStudioMetaStore';
import { listEdgeModels } from '../../data-api/edgeModelStore';
import { harvestDataSource, type HarvestedObject } from '../dbEnrichmentHarvest';
import { profileDataSource } from '../dbEnrichmentProfile';
import { organizeDataSource } from '../dbEnrichmentDomains';
import { translateDocumentation } from '../dbEnrichmentTranslation';
import { buildDbEnrichmentDocumentation } from '../dbEnrichmentDocumentation';
import { assertAiAvailableForEnrichment, draftQuestionAnswer, isAiAvailableForEnrichment, needsDescription, runEnrichment } from '../dbEnrichmentService';
import type { DbEnrichmentJobEnvelope } from '../../../domain/jobs/jobTypes';
import { groupAiUsageByRunAndModel } from '../../../domain/ai/aiUsageRepository';

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: vi.fn(),
    processChat: vi.fn(),
    resolveModel: vi.fn(),
  },
}));

vi.mock('../../../domain/db-enrichment/dbEnrichmentRepository', () => ({
  getSettings: vi.fn(),
  startRun: vi.fn().mockResolvedValue(undefined),
  appendRunLog: vi.fn().mockResolvedValue(undefined),
  setRunStage: vi.fn().mockResolvedValue(undefined),
  setRunResourceStatus: vi.fn().mockResolvedValue(undefined),
  updateRunProgress: vi.fn().mockResolvedValue(undefined),
  completeRun: vi.fn().mockResolvedValue(undefined),
  cancelRun: vi.fn().mockResolvedValue(undefined),
  reapplyAnsweredQuestions: vi.fn().mockResolvedValue(0),
  createQuestion: vi.fn().mockResolvedValue({ id: 1, created: true }),
  dismissOpenQuestionsFor: vi.fn().mockResolvedValue(0),
  getQuestion: vi.fn(),
  getKnowledgeForObject: vi.fn().mockResolvedValue(undefined),
  pauseRun: vi.fn().mockResolvedValue(undefined),
  listDoneObjects: vi.fn().mockResolvedValue(new Set()),
  dbEnrichmentRunKey: (runId: number) => `db-enrichment:${runId}`,
  runObjectKey: (objectType: string, objectName: string) => `${objectType}:${objectName}`,
}));

vi.mock('../../../domain/ai/aiUsageRepository', () => ({ groupAiUsageByRunAndModel: vi.fn().mockResolvedValue([]) }));

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemsForObject: vi.fn(),
  listItemsForDataSource: vi.fn().mockResolvedValue([]),
  updateItemMeaning: vi.fn().mockResolvedValue(undefined),
  patchItemDetails: vi.fn().mockResolvedValue(undefined),
  syncInferredRelations: vi.fn().mockResolvedValue({ created: 0, updated: 0, removed: 0 }),
  relationItemName: (edge: { fromColumn: string; toTable: string; toColumn: string }) => `${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`,
  isDescribedStatus: (status: string) => ['inferred', 'verified', 'human'].includes(status),
}));

vi.mock('../dbEnrichmentHarvest', () => ({ harvestDataSource: vi.fn() }));
vi.mock('../dbEnrichmentProfile', () => ({ profileDataSource: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../dbEnrichmentDomains', () => ({ organizeDataSource: vi.fn().mockResolvedValue({ domains: 0, named: 0, moved: 0, terms: 0, failed: 0 }) }));
vi.mock('../dbEnrichmentTranslation', () => ({ translateDocumentation: vi.fn().mockResolvedValue({ total: 0, translated: 0, failed: 0, stopped: false }) }));
vi.mock('../dbEnrichmentDocumentation', () => ({ buildDbEnrichmentDocumentation: vi.fn().mockResolvedValue({ dataSourceId: 'ds', language: 'en' }) }));
vi.mock('../dbEnrichmentMetrics', () => ({
  computeDbEnrichmentMetrics: vi.fn().mockResolvedValue({ coverage: 0.5, confidence: 0.6, verified: 0 }),
}));
vi.mock('../../data-api/edgeModelStudioMetaStore', () => ({ getEdgeModelStudioMetaBySchemaKey: vi.fn().mockReturnValue(null) }));
vi.mock('../../data-api/edgeModelStore', () => ({ listEdgeModels: vi.fn().mockReturnValue([]) }));
vi.mock('../../../../shared/lib/edgeModelStory', () => ({ readModelStoryFromExtensions: vi.fn().mockReturnValue('') }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotificationForRole: vi.fn().mockResolvedValue(undefined) }));

const CHAT_MODEL = {
  id: 'gpt-test',
  name: 'GPT Test',
  provider: 'openai' as const,
  modelId: 'gpt-4.1',
  enabled: true,
  capabilities: { chat: true },
};
const CHEAP_MODEL = { ...CHAT_MODEL, id: 'gpt-cheap', name: 'GPT Cheap' };

const enabledSettings = {
  enabled: true,
  defaultModelId: 'gpt-test',
  models: [CHAT_MODEL, CHEAP_MODEL],
} as unknown as AiSettings;

const settingsWith = (patch: Partial<DbEnrichmentSettings>): DbEnrichmentSettings => ({ ...DEFAULT_DB_ENRICHMENT_SETTINGS, ...patch });

const column = (name: string, dataType: string, isPrimaryKey = false) => ({ name, dataType, isPrimaryKey, nullable: !isPrimaryKey, suggestedFieldType: 'string' as const });

/** The profiles table: an FK to a lookup, a coded column with frequent values, a free name and a primary key. */
const PROFILES: HarvestedObject = {
  objectType: 'TABLE',
  objectName: 'user_profiles',
  columns: [
    column('id', 'bigint', true),
    column('display_name', 'varchar'),
    column('nickname', 'varchar'),
    column('gender_code', 'varchar'),
    column('tier', 'int'),
  ],
  parameters: [],
  relations: [{ fromTable: 'user_profiles', fromColumn: 'gender_code', toTable: 'lookup_values', toColumn: 'id' }],
  definition: null,
  parentObject: null,
  rowCount: 1200,
  comment: null,
  columnComments: new Map(),
  dependsOn: [],
  usedBy: [],
  incomingReferences: 0,
  queryExecutions: 0,
  importance: 0.5,
  outOfScope: false,
  definitionHash: 'h1',
  changed: true,
  missingProfile: false,
};

const item = (patch: Partial<DbEnrichmentItem> & Pick<DbEnrichmentItem, 'itemKind' | 'itemName'>): DbEnrichmentItem => ({
  id: 1,
  dataSourceId: 'ds-1',
  objectType: 'TABLE',
  objectName: 'user_profiles',
  description: null,
  details: {},
  evidence: [],
  confidence: null,
  confidenceBasis: null,
  status: 'pending',
  importance: 0.5,
  definitionHash: 'h1',
  staleSince: null,
  lastRunId: 1,
  updatedAt: null,
  ...patch,
});

const profileItems = (): DbEnrichmentItem[] => [
  item({ itemKind: 'OBJECT', itemName: '' }),
  item({ itemKind: 'COLUMN', itemName: 'id', status: 'inferred', confidence: 0.5, confidenceBasis: 'template', description: 'Primary key.', details: { dataType: 'bigint', isPrimaryKey: true } }),
  item({ itemKind: 'COLUMN', itemName: 'display_name', details: { dataType: 'varchar' } }),
  item({ itemKind: 'COLUMN', itemName: 'nickname', details: { dataType: 'varchar' } }),
  item({ itemKind: 'COLUMN', itemName: 'gender_code', details: { dataType: 'varchar' } }),
  item({
    itemKind: 'COLUMN',
    itemName: 'tier',
    details: {
      dataType: 'int',
      profile: {
        rowsSampled: 1200, nullRatio: 0, distinctCount: 3, minLength: null, maxLength: null,
        category: 'code', patterns: [], personal: false,
        topValues: [{ value: '1', count: 1000 }, { value: '2', count: 150 }, { value: '3', count: 50 }],
        topValuesComplete: true,
      },
    },
  }),
];

const makeDataSourcesService = () => ({
  list: vi.fn().mockReturnValue({ body: { success: true, items: [{ id: 'ds-1', name: 'Main DB', type: 'PostgreSQL' }], totalCount: 1 } }),
  listObjectFields: vi.fn().mockResolvedValue({ body: { success: true, items: [column('id', 'varchar', true), column('label', 'varchar')] } }),
  executeDataSourceQuery: vi.fn().mockResolvedValue({ body: { success: true, data: [{ id: 'g1', label: 'Male' }, { id: 'g2', label: 'Female' }] } }),
});

/** Answers every column asked about in the prompt, non-ambiguous. */
const echoColumns = () => {
  vi.mocked(aiManager.processChat).mockReset().mockImplementation(async (messages) => {
    const content = (messages as { content: string }[]).at(-1)?.content ?? '';
    const names = Array.from(content.matchAll(/^- (\w+) \(/gm)).map((match) => match[1]);
    return JSON.stringify({
      tablePurpose: 'Stores profile details for users.',
      columns: names.map((name) => ({ columnName: name, meaning: `Meaning of ${name}.`, ambiguous: false })),
    });
  });
};

const meaningWrites = () => vi.mocked(itemRepository.updateItemMeaning).mock.calls.map(([input]) => input);
const writeFor = (itemName: string) => meaningWrites().filter((input) => input.itemName === itemName).at(-1);
const prompts = () => vi.mocked(aiManager.processChat).mock.calls
  .map(([messages]) => (messages as { content: string }[]).at(-1)?.content ?? '').join('\n');
const lastResources = () => vi.mocked(dbEnrichmentRepository.setRunResourceStatus).mock.calls.at(-1)?.[1] ?? [];

const envelope: DbEnrichmentJobEnvelope = { runId: 1, dataSourceId: 'ds-1', scope: 'FULL', mode: 'incremental' };
const edgeDbQuery: EdgeDbQueryFn = vi.fn().mockResolvedValue({ data: [], count: 0 });

const resolveModelAsChat = () => {
  vi.mocked(aiManager.resolveModel).mockImplementation(((modelId: string) => ({
    entry: { ...CHAT_MODEL, id: modelId },
  })) as never);
};

describe('assertAiAvailableForEnrichment', () => {
  beforeEach(() => {
    vi.mocked(aiManager.getSettings).mockReset().mockReturnValue(enabledSettings);
    resolveModelAsChat();
  });

  it('throws 503 when AI is disabled in platform settings', () => {
    vi.mocked(aiManager.getSettings).mockReturnValue({ ...enabledSettings, enabled: false });
    expect(() => assertAiAvailableForEnrichment()).toThrow(HttpError);
    expect(isAiAvailableForEnrichment()).toBe(false);
  });

  it('returns the default chat model when no allow list is set', () => {
    expect(assertAiAvailableForEnrichment()).toBe('gpt-test');
    expect(isAiAvailableForEnrichment()).toBe(true);
  });

  it('rejects a requested model the allow list does not include', () => {
    expect(() => assertAiAvailableForEnrichment('gpt-test', ['gpt-cheap'])).toThrow(/not allowed/);
  });

  it('falls back to the first allowed model when the default is not allowed', () => {
    expect(assertAiAvailableForEnrichment(undefined, ['gpt-cheap'])).toBe('gpt-cheap');
  });

  it('throws 503 when no allowed model is enabled', () => {
    expect(() => assertAiAvailableForEnrichment(undefined, ['gone-model'])).toThrow(HttpError);
  });
});

describe('runEnrichment', () => {
  let dataSourcesService: ReturnType<typeof makeDataSourcesService>;
  const run = (overrides: Partial<DbEnrichmentJobEnvelope> = {}) => runEnrichment(
    { ...envelope, ...overrides },
    { dataSourcesService: dataSourcesService as unknown as DataSourcesService, edgeDbQuery },
  );

  beforeEach(() => {
    vi.clearAllMocks();
    dataSourcesService = makeDataSourcesService();
    vi.mocked(aiManager.getSettings).mockReturnValue(enabledSettings);
    resolveModelAsChat();
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(dbEnrichmentRepository.createQuestion).mockResolvedValue({ id: 1, created: true });
    vi.mocked(harvestDataSource).mockResolvedValue([PROFILES]);
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems());
    vi.mocked(itemRepository.listItemsForDataSource).mockResolvedValue([]);
    vi.mocked(getEdgeModelStudioMetaBySchemaKey).mockReturnValue(null);
    vi.mocked(listEdgeModels).mockReturnValue([]);
    echoColumns();
  });

  it('runs harvest, profile and describe in order and completes the run', async () => {
    await run();
    const stages = vi.mocked(dbEnrichmentRepository.setRunStage).mock.calls.map(([, stage]) => stage);
    expect(stages).toEqual(['harvest', 'profile', 'relate', 'describe', 'organize', 'index']);
    expect(organizeDataSource).toHaveBeenCalledWith(expect.objectContaining({ dataSourceId: 'ds-1', runId: 1, forceModel: false }));
    expect(vi.mocked(organizeDataSource).mock.calls[0][0].ladder.length).toBeGreaterThan(0);
    expect(harvestDataSource).toHaveBeenCalledOnce();
    expect(profileDataSource).toHaveBeenCalledWith(expect.objectContaining({ mode: 'incremental' }));
    expect(dbEnrichmentRepository.reapplyAnsweredQuestions).toHaveBeenCalledWith('ds-1');
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalledWith(1, 0.6);
  });

  /** A cancel check that answers "cancelled" from its `at`-th call on (1 = the first check). */
  const cancelFrom = (at: number) => {
    let calls = 0;
    return vi.fn(async () => { calls += 1; return calls >= at; });
  };
  const runWithCancel = (isCancelRequested: () => Promise<boolean>, overrides: Partial<DbEnrichmentJobEnvelope> = {}) => runEnrichment(
    { ...envelope, ...overrides },
    { dataSourcesService: dataSourcesService as unknown as DataSourcesService, edgeDbQuery, isCancelRequested },
  );

  it('a run that is not cancelled checks between stages and objects and finishes', async () => {
    const check = cancelFrom(Number.POSITIVE_INFINITY);
    expect(await runWithCancel(check)).toBe('finished');
    // harvest, profile, relate, describe, one object, organize, suggest, index.
    expect(check).toHaveBeenCalledTimes(8);
    expect(dbEnrichmentRepository.cancelRun).not.toHaveBeenCalled();
  });

  it('a cancel during describe stops before the next object, keeps what was written, and cancels the run', async () => {
    vi.mocked(harvestDataSource).mockResolvedValue([PROFILES, { ...PROFILES, objectName: 'user_settings' }]);
    // Checks 1-4 are the stages up to describe, 5 the first object; the 6th (second object) says cancelled.
    expect(await runWithCancel(cancelFrom(6))).toBe('cancelled');
    const processed = vi.mocked(dbEnrichmentRepository.updateRunProgress).mock.calls
      .map(([, patch]) => patch.tablesProcessed).filter((value) => value !== undefined);
    expect(processed).toEqual([1]);
    expect(organizeDataSource).not.toHaveBeenCalled();
    expect(dbEnrichmentRepository.completeRun).not.toHaveBeenCalled();
    expect(dbEnrichmentRepository.cancelRun).toHaveBeenCalledWith(1);
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(1, 'Cancelled: the run stopped where it was; what it wrote before stays.');
  });

  it('a cancel before a stage stops the run there', async () => {
    expect(await runWithCancel(cancelFrom(2))).toBe('cancelled');
    const stages = vi.mocked(dbEnrichmentRepository.setRunStage).mock.calls.map(([, stage]) => stage);
    expect(stages).toEqual(['harvest']);
    expect(profileDataSource).not.toHaveBeenCalled();
  });

  it('a translate run stops at the next batch once cancelled', async () => {
    vi.mocked(translateDocumentation).mockImplementationOnce(async (ctx) => {
      await ctx.onProgress?.(10, 30);
      throw new Error('not reached');
    });
    expect(await runWithCancel(cancelFrom(2), { scope: 'TRANSLATE', language: 'fa' })).toBe('cancelled');
    expect(dbEnrichmentRepository.cancelRun).toHaveBeenCalledWith(1);
  });

  it('#112 Phase 4: an organize run only groups into domains, asking the model about every domain', async () => {
    await run({ scope: 'ORGANIZE' });
    const stages = vi.mocked(dbEnrichmentRepository.setRunStage).mock.calls.map(([, stage]) => stage);
    expect(stages).toEqual(['organize', 'index']);
    expect(harvestDataSource).not.toHaveBeenCalled();
    expect(organizeDataSource).toHaveBeenCalledWith(expect.objectContaining({ forceModel: true }));
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalledWith(1, 0.6);
  });

  it('#112 Phase 4: a translate run only translates the documentation into its language', async () => {
    await run({ scope: 'TRANSLATE', language: 'fa' });
    const stages = vi.mocked(dbEnrichmentRepository.setRunStage).mock.calls.map(([, stage]) => stage);
    expect(stages).toEqual(['translate']);
    expect(harvestDataSource).not.toHaveBeenCalled();
    expect(buildDbEnrichmentDocumentation).toHaveBeenCalledOnce();
    expect(translateDocumentation).toHaveBeenCalledWith(expect.objectContaining({ language: 'fa' }));
    expect(vi.mocked(translateDocumentation).mock.calls[0][0].ladder.length).toBeGreaterThan(0);
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalledWith(1, 0.6);
  });

  it('#112 Phase 4: a translate run without a model or a language translates nothing and completes', async () => {
    await run({ scope: 'TRANSLATE' });
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(1, 'No language to translate into: nothing was translated.');
    vi.mocked(aiManager.getSettings).mockReturnValue({ ...enabledSettings, enabled: false });
    await run({ scope: 'TRANSLATE', language: 'ar' });
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(1, 'No allowed AI model is available: nothing was translated.');
    expect(translateDocumentation).not.toHaveBeenCalled();
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalledTimes(2);
  });

  it('#112 Phase 4: a run scoped to some objects, or with domains off, does not organize', async () => {
    await run({ scope: 'TABLES', tables: ['base_user_profiles'] });
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(settingsWith({ domains: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.domains, enabled: false } }));
    await run();
    expect(organizeDataSource).not.toHaveBeenCalled();
  });

  it('#112 Phase 4: a failure while organizing is logged and the run still completes', async () => {
    vi.mocked(organizeDataSource).mockRejectedValueOnce(new Error('boom'));
    await run();
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(1, 'Grouping into domains failed: boom');
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalled();
  });

  it('still harvests and profiles without a usable model, and says why descriptions were skipped', async () => {
    vi.mocked(aiManager.getSettings).mockReturnValue({ ...enabledSettings, enabled: false });
    await run();
    expect(dbEnrichmentRepository.startRun).toHaveBeenCalledWith(1, undefined);
    expect(harvestDataSource).toHaveBeenCalledOnce();
    expect(aiManager.processChat).not.toHaveBeenCalled();
    expect(lastResources()).toContainEqual(expect.objectContaining({ resource: 'llm', state: 'skipped', reason: 'no_model' }));
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalled();
  });

  it('uses only a model the data source allows', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(settingsWith({ allowedModelIds: ['gpt-cheap'] }));
    await run();
    expect(dbEnrichmentRepository.startRun).toHaveBeenCalledWith(1, 'gpt-cheap');
    expect(vi.mocked(aiManager.processChat).mock.calls.every((call) => call[1] === 'gpt-cheap')).toBe(true);
  });

  it('writes a semantic-layer note as human knowledge and never asks the model about it', async () => {
    vi.mocked(getEdgeModelStudioMetaBySchemaKey).mockReturnValue({
      columnMeta: [{ columnName: 'display_name', displayLabel: "The user's public display name." }],
      extensions: {},
    } as never);
    await run();
    expect(writeFor('display_name')).toMatchObject({ status: 'human', confidenceBasis: 'human_authored', confidence: 1 });
    const candidates = prompts().split('Columns needing your help').slice(1).join('');
    expect(candidates).not.toContain('- display_name (');
  });

  it('describes an FK column from sampled lookup rows at the fk_lookup_sampled confidence of the settings', async () => {
    await run();
    expect(writeFor('gender_code')).toMatchObject({ status: 'inferred', confidenceBasis: 'fk_lookup_sampled', confidence: 0.9 });
    expect(prompts()).toContain('"label":"Male"');
  });

  it('reuses the profile frequent values as the sample of a coded column', async () => {
    await run();
    expect(prompts()).toContain('- tier (int) [code, 3 distinct, 0% null]: ["1"×1000, "2"×150, "3"×50] (complete set of distinct values)');
    expect(writeFor('tier')).toMatchObject({ confidenceBasis: 'value_sampled' });
  });

  it('sends no row data when the data source setting is off, and records why', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(settingsWith({ sendRowDataToModels: false }));
    await run();
    expect(dataSourcesService.executeDataSourceQuery).not.toHaveBeenCalled();
    expect(prompts()).toContain('- tier (int) [code, 3 distinct, 0% null]: (no sample available)');
    expect(writeFor('tier')).toMatchObject({ confidenceBasis: 'name_pattern_only' });
    expect(lastResources()).toContainEqual(expect.objectContaining({ resource: 'sampleData', state: 'skipped', reason: 'disabled_in_settings' }));
  });

  it('sends no row data to a cloud model when the AI privacy setting forbids it', async () => {
    vi.mocked(aiManager.getSettings).mockReturnValue({ ...enabledSettings, agent: { sendSampleDataToCloudModels: false } } as unknown as AiSettings);
    await run();
    expect(dataSourcesService.executeDataSourceQuery).not.toHaveBeenCalled();
    expect(lastResources()).toContainEqual(expect.objectContaining({ resource: 'sampleData', reason: 'disabled_in_ai_settings' }));
  });

  it('never samples a column the semantic layer marks personal', async () => {
    vi.mocked(listEdgeModels).mockReturnValue([
      { id: 'em', dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'user_profiles', semantic: { columns: { tier: { personal: true } } } },
    ] as never);
    await run();
    expect(prompts()).toContain('- tier (int) [code, 3 distinct, 0% null]: (no sample available)');
  });

  it('asks a question and marks the column for review when the model is not sure', async () => {
    vi.mocked(aiManager.processChat).mockReset().mockResolvedValue(JSON.stringify({
      tablePurpose: 'Stores profile details for users.',
      columns: [{ columnName: 'nickname', meaning: '', ambiguous: true, ambiguityReason: 'Too generic.' }],
    }));
    await run();
    expect(dbEnrichmentRepository.createQuestion).toHaveBeenCalledWith(expect.objectContaining({ columnName: 'nickname', kind: 'column_meaning' }));
    expect(writeFor('nickname')).toMatchObject({ status: 'needs-review', confidenceBasis: 'unresolved', confidence: 0 });
  });

  it('does not count a question that already existed as new', async () => {
    vi.mocked(dbEnrichmentRepository.createQuestion).mockResolvedValue({ id: 7, created: false });
    vi.mocked(aiManager.processChat).mockReset().mockResolvedValue(JSON.stringify({
      columns: [{ columnName: 'nickname', meaning: '', ambiguous: true }],
    }));
    await run();
    const progress = vi.mocked(dbEnrichmentRepository.updateRunProgress).mock.calls.at(-1)?.[1];
    expect(progress).toMatchObject({ questionsCreated: 0 });
  });

  it('asks nobody about a column of an unimportant object, and says so on the column', async () => {
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems().map((entry) => ({ ...entry, importance: 0.01 })));
    vi.mocked(aiManager.processChat).mockReset().mockResolvedValue(JSON.stringify({
      columns: [{ columnName: 'nickname', meaning: '', ambiguous: true, ambiguityReason: 'Too generic.' }],
    }));
    await run();
    expect(dbEnrichmentRepository.createQuestion).not.toHaveBeenCalled();
    expect(writeFor('nickname')).toMatchObject({
      status: 'needs-review',
      evidence: [{ basis: 'unresolved', note: 'Low importance: no question was asked. Too generic.' }],
    });
  });

  it('closes the question about a column once the engine settles it', async () => {
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems().map((entry) => (
      entry.itemName === 'nickname' ? { ...entry, status: 'needs-review' as const, confidenceBasis: 'unresolved' as const } : entry
    )));
    echoColumns();
    await run({ mode: 'full' });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledTimes(1);
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledWith({ dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'user_profiles', columnName: 'nickname' });
  });

  it('tells the model what a reviewer said when asking it to try again', async () => {
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems().map((entry) => (
      entry.itemName === 'nickname' ? { ...entry, status: 'needs-review' as const, details: { ...entry.details, reviewHint: 'Shown on the forum.' } } : entry
    )));
    echoColumns();
    await run({ mode: 'full' });
    expect(prompts()).toContain('- nickname (varchar): (no sample available) - a reviewer\'s hint about this column: "Shown on the forum."');
  });

  it('writes the table purpose from the model', async () => {
    await run();
    expect(writeFor('')).toMatchObject({ itemKind: 'OBJECT', description: 'Stores profile details for users.', status: 'inferred' });
  });

  it('leaves engine answers alone in an incremental run and describes them again in a full run', async () => {
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems().map((entry) => (
      entry.itemKind === 'COLUMN' && entry.itemName === 'nickname'
        ? { ...entry, status: 'inferred' as const, description: 'Old.', confidence: 0.4, confidenceBasis: 'name_pattern_only' as const }
        : entry
    )));
    await run({ mode: 'incremental' });
    expect(prompts()).not.toContain('- nickname (');

    vi.mocked(aiManager.processChat).mockClear();
    await run({ mode: 'full' });
    expect(prompts()).toContain('- nickname (');
  });

  it('resolves a column through a tie-break pass and discounts its confidence', async () => {
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems().filter((entry) => (
      entry.itemKind !== 'COLUMN' || entry.itemName === 'nickname'
    )));
    const answer = (ambiguous: boolean) => JSON.stringify({
      tablePurpose: 'Stores profile details for users.',
      columns: [{ columnName: 'nickname', meaning: ambiguous ? '' : 'A short informal name.', ambiguous }],
    });
    vi.mocked(aiManager.processChat).mockReset()
      .mockResolvedValueOnce(answer(false))
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce(answer(false));
    await run();
    expect(aiManager.processChat).toHaveBeenCalledTimes(3);
    expect(writeFor('nickname')?.confidenceBasis).toBe('name_pattern_only');
    expect(writeFor('nickname')?.confidence).toBeCloseTo(DEFAULT_DB_ENRICHMENT_SETTINGS.confidenceByBasis.name_pattern_only * DEFAULT_DB_ENRICHMENT_SETTINGS.describe.tieBreakConfidenceDiscount);
  });

  it('splits a batch and retries the halves when the whole call fails', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(settingsWith({
      describe: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.describe, selfConsistencyPasses: 1 },
    }));
    const echo = vi.mocked(aiManager.processChat).getMockImplementation()!;
    let failed = false;
    vi.mocked(aiManager.processChat).mockImplementation(async (...args) => {
      if (!failed) {
        failed = true;
        throw new Error('context overflow');
      }
      return echo(...args);
    });
    await run();
    expect(writeFor('nickname')).toMatchObject({ status: 'inferred' });
    expect(writeFor('tier')).toMatchObject({ status: 'inferred' });
  });

  it('describes only in-scope objects, and skips a routine whose definition could not be read', async () => {
    vi.mocked(harvestDataSource).mockResolvedValue([
      PROFILES,
      { ...PROFILES, objectName: 'tmp_copy', outOfScope: true },
      { ...PROFILES, objectType: 'PROCEDURE', objectName: 'usp_sync', columns: [], relations: [] },
    ]);
    await run();
    const described = vi.mocked(itemRepository.listItemsForObject).mock.calls.map(([, , name]) => name);
    expect(described).toEqual(['user_profiles']);
  });
});

describe('runEnrichment — #112 Phase 2 routing, limits and resume', () => {
  let dataSourcesService: ReturnType<typeof makeDataSourcesService>;
  const run = (overrides: Partial<DbEnrichmentJobEnvelope> = {}) => runEnrichment(
    { ...envelope, ...overrides },
    { dataSourcesService: dataSourcesService as unknown as DataSourcesService, edgeDbQuery },
  );
  const logLines = () => vi.mocked(dbEnrichmentRepository.appendRunLog).mock.calls.map(([, message]) => message);
  const pricedSettings = {
    ...enabledSettings,
    models: [
      { ...CHAT_MODEL, pricing: { inputPerMillion: 10, outputPerMillion: 30, currency: 'USD' } },
      { ...CHEAP_MODEL, pricing: { inputPerMillion: 0.1, outputPerMillion: 0.4, currency: 'USD' } },
    ],
  } as unknown as AiSettings;

  beforeEach(() => {
    vi.clearAllMocks();
    dataSourcesService = makeDataSourcesService();
    vi.mocked(aiManager.getSettings).mockReturnValue(pricedSettings);
    resolveModelAsChat();
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(dbEnrichmentRepository.createQuestion).mockResolvedValue({ id: 1, created: true });
    vi.mocked(dbEnrichmentRepository.listDoneObjects).mockResolvedValue(new Set());
    vi.mocked(groupAiUsageByRunAndModel).mockResolvedValue([]);
    vi.mocked(harvestDataSource).mockResolvedValue([PROFILES]);
    vi.mocked(itemRepository.listItemsForObject).mockImplementation(async () => profileItems());
    vi.mocked(itemRepository.listItemsForDataSource).mockResolvedValue([]);
    echoColumns();
  });

  it('starts on the cheapest allowed model and sends an invalid answer to the next one', async () => {
    const echo = vi.mocked(aiManager.processChat).getMockImplementation()!;
    vi.mocked(aiManager.processChat).mockImplementation(async (messages, modelId, system) => (
      modelId === 'gpt-cheap' ? 'not an answer' : echo(messages, modelId, system)
    ));
    await run();
    expect(dbEnrichmentRepository.startRun).toHaveBeenCalledWith(1, 'gpt-cheap');
    const models = vi.mocked(aiManager.processChat).mock.calls.map(([, modelId]) => modelId);
    expect(models[0]).toBe('gpt-cheap');
    expect(models).toContain('gpt-test');
    expect(logLines()).toContainEqual(expect.stringContaining('gpt-cheap → gpt-test'));
    expect(logLines()).toContainEqual(expect.stringContaining('asked gpt-test'));
    expect(writeFor('display_name')).toMatchObject({ description: 'Meaning of display_name.' });
  });

  it('uses only the chosen model when the operator picked one', async () => {
    await run({ modelId: 'gpt-test', modelRequested: true });
    expect(dbEnrichmentRepository.startRun).toHaveBeenCalledWith(1, 'gpt-test');
    expect(new Set(vi.mocked(aiManager.processChat).mock.calls.map(([, modelId]) => modelId))).toEqual(new Set(['gpt-test']));
  });

  it('pauses before the next object once a limit is reached, and does not complete the run', async () => {
    vi.mocked(groupAiUsageByRunAndModel).mockResolvedValue([
      { runKey: 'db-enrichment:1', modelId: 'gpt-cheap', currency: 'USD', calls: 3, inputTokens: 900, outputTokens: 200, cachedInputTokens: 0, costMicros: 0 },
    ]);
    await run({ limits: { maxTokens: 1000, maxCost: null, maxMinutes: null } });
    expect(aiManager.processChat).not.toHaveBeenCalled();
    expect(dbEnrichmentRepository.pauseRun).toHaveBeenCalledWith(1, expect.objectContaining({ reason: 'tokens', doneObjects: [] }));
    expect(dbEnrichmentRepository.completeRun).not.toHaveBeenCalled();
    expect(logLines()).toContainEqual(expect.stringContaining('Paused: the token limit'));
  });

  it('keeps describing while the run is under its limits', async () => {
    await run({ limits: { maxTokens: 1_000_000, maxCost: 5, maxMinutes: 60 } });
    expect(dbEnrichmentRepository.pauseRun).not.toHaveBeenCalled();
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalled();
  });

  it('a run scoped to one object profiles and describes only that object', async () => {
    const other = { ...PROFILES, objectName: 'audit_log', relations: [] };
    vi.mocked(harvestDataSource).mockResolvedValue([PROFILES, other]);
    await run({ scope: 'TABLES', tables: ['user_profiles'], mode: 'full' });
    const profiled = vi.mocked(profileDataSource).mock.calls[0][0].objects.map((object) => object.objectName);
    expect(profiled).toEqual(['user_profiles']);
    expect(itemRepository.listItemsForObject).not.toHaveBeenCalledWith('ds-1', 'TABLE', 'audit_log');
  });

  it('a resumed run skips the objects the paused run had finished', async () => {
    vi.mocked(dbEnrichmentRepository.listDoneObjects).mockResolvedValue(new Set(['TABLE:user_profiles']));
    await run({ resumeOfRunIds: [7] });
    expect(dbEnrichmentRepository.listDoneObjects).toHaveBeenCalledWith([7]);
    expect(aiManager.processChat).not.toHaveBeenCalled();
    expect(logLines()).toContainEqual(expect.stringContaining('Resuming: 1 object(s) were finished by the paused run, 0 left.'));
    expect(dbEnrichmentRepository.completeRun).toHaveBeenCalled();
  });
});

describe('needsDescription', () => {
  it('describes the model\'s own answers again in a full run, definitions included, and never people\'s text', () => {
    const answer = (confidenceBasis: DbEnrichmentItem['confidenceBasis'], status: DbEnrichmentItem['status'] = 'inferred') => (
      item({ itemKind: 'OBJECT', itemName: '', status, confidenceBasis })
    );
    expect(needsDescription(answer('definition_read'), 'full')).toBe(true);
    expect(needsDescription(answer('value_sampled'), 'full')).toBe(true);
    expect(needsDescription(answer('definition_read'), 'incremental')).toBe(false);
    expect(needsDescription(answer('existing_comment'), 'full')).toBe(false);
    expect(needsDescription(answer('human_authored', 'human'), 'full')).toBe(false);
    expect(needsDescription(answer('definition_read', 'verified'), 'full')).toBe(false);
  });
});

describe('draftQuestionAnswer', () => {
  const openQuestion = {
    id: 42,
    dataSourceId: 'ds-1',
    runId: 1,
    objectType: 'TABLE' as const,
    objectName: 'shop_contents',
    columnName: 'body',
    kind: 'value_glossary' as const,
    question: "What does the 'body' column on 'shop_contents' mean?",
    reason: ['No foreign key found for this column.'],
    candidates: [],
    status: 'open' as const,
    answer: null,
    answeredBy: null,
    answeredAt: null,
    createdAt: '2026-08-28T00:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiManager.getSettings).mockReturnValue(enabledSettings);
    resolveModelAsChat();
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(aiManager.processChat).mockReset().mockResolvedValue('HTML body of the Shop page.');
    vi.mocked(dbEnrichmentRepository.getQuestion).mockResolvedValue(openQuestion);
    vi.mocked(dbEnrichmentRepository.getKnowledgeForObject).mockResolvedValue(undefined);
  });

  it('returns a draft without saving anything', async () => {
    const draft = await draftQuestionAnswer(42, 'gpt-test');
    expect(draft).toBe('HTML body of the Shop page.');
    expect(aiManager.processChat).toHaveBeenCalledOnce();
    expect(itemRepository.updateItemMeaning).not.toHaveBeenCalled();
  });

  it('throws 404 when the question is missing', async () => {
    vi.mocked(dbEnrichmentRepository.getQuestion).mockResolvedValue(undefined);
    await expect(draftQuestionAnswer(99)).rejects.toMatchObject({ statusCode: 404 });
  });
});
