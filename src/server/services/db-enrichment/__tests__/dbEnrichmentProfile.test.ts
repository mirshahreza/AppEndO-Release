import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentColumnProfile } from '../../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { HarvestedObject } from '../dbEnrichmentHarvest';
import { profileDataSource } from '../dbEnrichmentProfile';
import { DbEnrichmentResourceTracker } from '../dbEnrichmentResources';

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  patchItemDetails: vi.fn().mockResolvedValue(undefined),
}));

const field = (name: string, dataType: string, isPrimaryKey = false) => ({ name, dataType, isPrimaryKey, nullable: !isPrimaryKey, suggestedFieldType: 'string' as const });

const CUSTOMERS: HarvestedObject = {
  objectType: 'TABLE',
  objectName: 'customers',
  columns: [
    field('id', 'int', true),
    field('contact', 'varchar'),
    field('birth_date', 'varchar'),
    field('status', 'int'),
    field('is_active', 'bit'),
    field('note', 'varchar'),
  ],
  parameters: [],
  relations: [],
  definition: null,
  parentObject: null,
  rowCount: 100,
  comment: null,
  columnComments: new Map(),
  dependsOn: [],
  usedBy: [],
  incomingReferences: 0,
  queryExecutions: 0,
  importance: 0.2,
  outOfScope: false,
  definitionHash: 'h',
  changed: true,
  missingProfile: true,
};

const edgeDbQuery: EdgeDbQueryFn = vi.fn(async (sql: string) => {
  if (sql.includes('rows_sampled')) {
    return {
      data: [{
        rows_sampled: 100,
        nn_0: 100, d_0: 100,
        nn_1: 90, d_1: 90, mn_1: 11, mx_1: 30,
        nn_2: 100, d_2: 80, mn_2: 10, mx_2: 10,
        nn_3: 100, d_3: 3,
        nn_4: 100, d_4: 2,
        nn_5: 40, d_5: 40, mn_5: 5, mx_5: 200,
      }],
      count: 1,
    };
  }
  if (sql.includes('frequency')) {
    return { data: [{ value: 1, frequency: 70 }, { value: 2, frequency: 25 }, { value: 3, frequency: 5 }], count: 3 };
  }
  // Sample rows of the text columns, for pattern detection.
  return {
    data: Array.from({ length: 10 }, (_, index) => ({
      contact: `user${index}@example.com`,
      birth_date: `1370/0${(index % 9) + 1}/1${index % 9}`,
      note: `free text ${index}`,
    })),
    count: 10,
  };
}) as EdgeDbQueryFn;

const profiles = (): Map<string, DbEnrichmentColumnProfile> => new Map(
  vi.mocked(itemRepository.patchItemDetails).mock.calls.flatMap(([, , , patches]) => (
    patches.map((patch) => [patch.itemName, patch.patch.profile as DbEnrichmentColumnProfile])
  )),
);

const run = (overrides: Partial<Parameters<typeof profileDataSource>[0]> = {}) => profileDataSource({
  edgeDbQuery,
  dataSourceId: 'ds-1',
  sourceType: 'SQL Server',
  objects: [CUSTOMERS],
  mode: 'incremental',
  settings: DEFAULT_DB_ENRICHMENT_SETTINGS,
  resources: new DbEnrichmentResourceTracker(),
  isPersonalName: () => false,
  emit: async () => undefined,
  ...overrides,
});

describe('profileDataSource', () => {
  beforeEach(() => vi.clearAllMocks());

  it('measures null share and distinct values from the sample', async () => {
    await run();
    expect(profiles().get('contact')).toMatchObject({ rowsSampled: 100, nullRatio: 0.1, distinctCount: 90 });
  });

  it('detects value patterns and marks emails as personal', async () => {
    await run();
    expect(profiles().get('contact')).toMatchObject({ patterns: ['email'], personal: true, category: 'free_text' });
    expect(profiles().get('birth_date')).toMatchObject({ patterns: ['persian_date'], category: 'date_text' });
  });

  it('categorizes keys, codes and flags', async () => {
    await run();
    expect(profiles().get('id')?.category).toBe('identifier');
    expect(profiles().get('status')?.category).toBe('code');
    expect(profiles().get('is_active')?.category).toBe('flag');
  });

  it('keeps frequent values of a coded column, never of a personal one', async () => {
    await run();
    expect(profiles().get('status')).toMatchObject({
      topValues: [{ value: '1', count: 70 }, { value: '2', count: 25 }, { value: '3', count: 5 }],
      topValuesComplete: true,
    });
    expect(profiles().get('contact')?.topValues).toBeUndefined();
  });

  it('treats a column the semantic layer marks personal as personal', async () => {
    await run({ isPersonalName: (_object, columnName) => columnName === 'status' });
    expect(profiles().get('status')).toMatchObject({ personal: true });
    expect(profiles().get('status')?.topValues).toBeUndefined();
  });

  it('skips unchanged, already profiled tables in an incremental run and profiles them in a full run', async () => {
    const unchanged = { ...CUSTOMERS, changed: false, missingProfile: false };
    await run({ objects: [unchanged] });
    expect(itemRepository.patchItemDetails).not.toHaveBeenCalled();
    await run({ objects: [unchanged], mode: 'full' });
    expect(itemRepository.patchItemDetails).toHaveBeenCalled();
  });

  it('reports a disabled profile stage and leaves out-of-scope tables alone', async () => {
    const resources = new DbEnrichmentResourceTracker();
    await run({ resources, settings: { ...DEFAULT_DB_ENRICHMENT_SETTINGS, profiling: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.profiling, enabled: false } } });
    expect(resources.get('profiling')).toMatchObject({ state: 'skipped', reason: 'disabled_in_settings' });

    const outOfScope = new DbEnrichmentResourceTracker();
    await run({ resources: outOfScope, objects: [{ ...CUSTOMERS, outOfScope: true }] });
    expect(outOfScope.get('profiling')).toMatchObject({ state: 'skipped', reason: 'none_found' });
  });

  it('reports a failed profile when the statistics query is refused', async () => {
    const resources = new DbEnrichmentResourceTracker();
    const refusing = vi.fn(async () => { throw new Error('permission denied'); }) as unknown as EdgeDbQueryFn;
    await run({ resources, edgeDbQuery: refusing });
    expect(resources.get('profiling')).toMatchObject({ state: 'failed', reason: 'no_permission' });
  });
});
