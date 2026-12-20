import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import { computeDbEnrichmentMetrics } from '../dbEnrichmentMetrics';

vi.mock('../../../domain/db-enrichment/dbEnrichmentRepository', () => ({
  getSettings: vi.fn(),
  listQuestions: vi.fn(),
  listRunsForDataSource: vi.fn(),
}));

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemMetricRows: vi.fn(),
  isDescribedStatus: (status: string) => ['inferred', 'verified', 'human'].includes(status),
}));

type Row = Awaited<ReturnType<typeof itemRepository.listItemMetricRows>>[number];
const row = (patch: Partial<Row>): Row => ({
  itemKind: 'COLUMN',
  objectType: 'TABLE',
  objectName: 'orders',
  status: 'pending',
  confidence: null,
  importance: null,
  ...patch,
});

describe('computeDbEnrichmentMetrics', () => {
  beforeEach(() => {
    vi.mocked(dbEnrichmentRepository.listQuestions).mockResolvedValue([]);
    vi.mocked(dbEnrichmentRepository.listRunsForDataSource).mockResolvedValue([]);
  });

  it('reports coverage, importance-weighted confidence and verified share, ignoring relations and out-of-scope objects', async () => {
    vi.mocked(itemRepository.listItemMetricRows).mockResolvedValue([
      row({ itemKind: 'OBJECT', objectName: 'orders', status: 'inferred', confidence: 0.8, importance: 0.9 }),
      row({ objectName: 'orders', status: 'human', confidence: 1 }),
      row({ objectName: 'orders', status: 'pending' }),
      row({ itemKind: 'RELATION', objectName: 'orders', status: 'inferred', confidence: 1 }),
      row({ itemKind: 'OBJECT', objectName: 'notes', status: 'inferred', confidence: 0.2, importance: 0 }),
      row({ itemKind: 'OBJECT', objectName: 'tmp_x', status: 'out-of-scope' }),
      row({ objectName: 'tmp_x', status: 'pending' }),
    ]);
    const metrics = await computeDbEnrichmentMetrics('ds-1', DEFAULT_DB_ENRICHMENT_SETTINGS);
    expect(metrics.itemsTotal).toBe(4);
    expect(metrics.itemsDescribed).toBe(3);
    expect(metrics.coverage).toBe(0.75);
    expect(metrics.itemsVerified).toBe(1);
    expect(metrics.verified).toBe(0.25);
    expect(metrics.itemsOutOfScope).toBe(2);
    // orders items weigh 1.0 each (0.1 + 0.9), notes weighs 0.1: (0.8 + 1 + 0.02) / 2.1.
    expect(metrics.confidence).toBeCloseTo(1.82 / 2.1, 4);
    expect(metrics.byObjectType.find((entry) => entry.objectType === 'TABLE')).toEqual({ objectType: 'TABLE', total: 2, described: 2, outOfScope: 1 });
  });

  it('is complete only when coverage and confidence pass and no important object has an open question', async () => {
    vi.mocked(itemRepository.listItemMetricRows).mockResolvedValue([
      row({ itemKind: 'OBJECT', objectName: 'orders', status: 'verified', confidence: 1, importance: 0.9 }),
      row({ objectName: 'orders', status: 'verified', confidence: 1 }),
    ]);
    expect((await computeDbEnrichmentMetrics('ds-1', DEFAULT_DB_ENRICHMENT_SETTINGS)).readiness).toBe('complete');

    vi.mocked(dbEnrichmentRepository.listQuestions).mockResolvedValue([{ objectType: 'TABLE', objectName: 'orders' }] as never);
    const blocked = await computeDbEnrichmentMetrics('ds-1', DEFAULT_DB_ENRICHMENT_SETTINGS);
    expect(blocked.blockingQuestionCount).toBe(1);
    expect(blocked.readiness).toBe('usable');
  });

  it('is empty with no knowledge and draft below the usable thresholds', async () => {
    vi.mocked(itemRepository.listItemMetricRows).mockResolvedValue([]);
    expect((await computeDbEnrichmentMetrics('ds-1', DEFAULT_DB_ENRICHMENT_SETTINGS)).readiness).toBe('empty');
    vi.mocked(itemRepository.listItemMetricRows).mockResolvedValue([row({ status: 'pending' }), row({ status: 'inferred', confidence: 0.9 })]);
    expect((await computeDbEnrichmentMetrics('ds-1', DEFAULT_DB_ENRICHMENT_SETTINGS)).readiness).toBe('draft');
  });
});
