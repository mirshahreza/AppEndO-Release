import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentSettings } from '../../../../shared/api/contracts/db-enrichment';
import type { VerifiedQuery } from '../../../../shared/api/contracts/verified-queries';
import {
  clearVerifiedExampleVectorsForTests,
  describeVerifiedSqlExamples,
  findVerifiedSqlExamples,
} from '../sqlConsoleVerifiedExamples';

const sqlQuery = (id: number, text: string, sql: string, dataSourceId = 'ds-1'): VerifiedQuery => ({
  id, question: { text, culture: 'us' }, answer: { kind: 'sql', dataSourceId, sql }, verifiedBy: 1, verifiedAt: '2026-12-01T00:00:00Z',
});

const QUERIES: VerifiedQuery[] = [
  sqlQuery(1, 'open orders by customer', 'SELECT customer_id, COUNT(*) FROM orders WHERE status = \'O\' GROUP BY customer_id'),
  sqlQuery(2, 'newest users', 'SELECT TOP 10 * FROM users ORDER BY id DESC'),
  sqlQuery(3, 'open orders by customer', 'SELECT 1', 'ds-2'),
  { id: 4, question: { text: 'open orders', culture: 'us' }, answer: { kind: 'operation', reference: {} as never }, verifiedBy: 1, verifiedAt: '2026-12-01T00:00:00Z' },
];

const withSqlConsole = (patch: Partial<DbEnrichmentSettings['sqlConsole']>, index: Partial<DbEnrichmentSettings['index']> = {}): DbEnrichmentSettings => ({
  ...DEFAULT_DB_ENRICHMENT_SETTINGS,
  sqlConsole: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.sqlConsole, ...patch },
  index: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.index, ...index },
});

/** Two-dimensional unit vectors: "orders" questions point one way, everything else the other. */
const embed = vi.fn(async (_modelId: string, text: string) => (
  /order|سفارش/i.test(text) ? new Float32Array([1, 0]) : new Float32Array([0, 1])
));

describe('#112 Phase 5c — verified SQL examples', () => {
  beforeEach(() => { clearVerifiedExampleVectorsForTests(); embed.mockClear(); });

  it('keeps only this data source\'s SQL answers, matched by words', async () => {
    const examples = await findVerifiedSqlExamples(
      { dataSourceId: 'ds-1', prompt: 'open orders', settings: withSqlConsole({}) },
      { listSqlQueries: async () => QUERIES, modelReady: () => false, embed },
    );
    expect(examples.map((example) => example.id)).toEqual([1]);
    expect(embed).not.toHaveBeenCalled();
  });

  it('finds a question in another language by meaning when the model is ready, and embeds each question once', async () => {
    const deps = { listSqlQueries: async () => QUERIES, modelReady: () => true, embed };
    const input = { dataSourceId: 'ds-1', prompt: 'سفارش‌های باز هر مشتری', settings: withSqlConsole({}) };
    expect((await findVerifiedSqlExamples(input, deps)).map((example) => example.id)).toEqual([1]);
    const callsAfterFirst = embed.mock.calls.length;
    await findVerifiedSqlExamples(input, deps);
    expect(embed.mock.calls.length - callsAfterFirst).toBe(1);
  });

  it('shows none when the setting is 0, and describes examples for the model', async () => {
    const none = await findVerifiedSqlExamples(
      { dataSourceId: 'ds-1', prompt: 'open orders', settings: withSqlConsole({ verifiedExamples: 0 }) },
      { listSqlQueries: async () => QUERIES, modelReady: () => true, embed },
    );
    expect(none).toEqual([]);
    expect(describeVerifiedSqlExamples([{ id: 1, question: 'q', sql: 'SELECT 1', score: 1 }])).toContain('Question: q\nSQL: SELECT 1');
    expect(describeVerifiedSqlExamples([])).toBe('');
  });
});
