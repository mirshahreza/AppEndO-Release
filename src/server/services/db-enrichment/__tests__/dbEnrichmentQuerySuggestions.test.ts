import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, sqlHasValuePlaceholder, type DbEnrichmentSettings } from '../../../../shared/api/contracts/db-enrichment';
import type { VerifiedQuery } from '../../../../shared/api/contracts/verified-queries';
import type { DraftTaskRoute } from '../../ai/localModels/draftTasks';
import * as queryPatternRepository from '../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { QueryPattern } from '../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import * as suggestionRepository from '../../../domain/db-enrichment/dbEnrichmentQuerySuggestionRepository';
import { hashQueryText, normalizeQueryText } from '../dbEnrichmentQueryLog';
import {
  approveQuerySuggestion,
  buildSuggestionUserContent,
  pickSuggestionShapes,
  rejectQuerySuggestion,
  suggestVerifiedQueries,
} from '../dbEnrichmentQuerySuggestions';

vi.mock('../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository', () => ({ listQueryPatterns: vi.fn() }));
vi.mock('../../../domain/db-enrichment/dbEnrichmentQuerySuggestionRepository', () => ({
  refreshPendingExecutions: vi.fn().mockResolvedValue(undefined),
  suggestedHashes: vi.fn(),
  insertQuerySuggestions: vi.fn().mockResolvedValue(undefined),
  getQuerySuggestion: vi.fn(),
  setQuerySuggestionStatus: vi.fn().mockResolvedValue(undefined),
}));

const shape = (queryText: string, executions: number, statementKind = 'SELECT'): QueryPattern => ({
  queryHash: hashQueryText(queryText), queryText, statementKind, executions, avgDurationMs: null, lastExecutedAt: null,
  tables: [], joins: [], logSource: 'query_store',
});

const orders = shape('SELECT * FROM orders WHERE customer_id = ?', 500);
const top = shape('SELECT COUNT(*) FROM orders', 900);
const update = shape('UPDATE orders SET note = ? WHERE id = ?', 5000, 'UPDATE');
const known = shape('SELECT name FROM customers WHERE id = ?', 300);
const verifiedShape = shape('SELECT id FROM products WHERE price > ?', 200);
const rare = shape('SELECT * FROM audit', 1);

const withLog: DbEnrichmentSettings = {
  ...DEFAULT_DB_ENRICHMENT_SETTINGS,
  queryLog: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.queryLog, enabled: true, suggestQuestions: 4 },
};
const route = { task: 'db-enrichment-labels', modelId: 'gpt-4o-mini', routedToLocal: false, privacyModelId: 'gpt-4o-mini' } as DraftTaskRoute;
const verified = (sql: string): VerifiedQuery => ({
  id: 1, question: { text: 'q', culture: 'us' }, answer: { kind: 'sql', dataSourceId: 'ds', sql }, verifiedBy: 1, verifiedAt: '2026-01-01',
});

describe('#112 Phase 6c — verified-query suggestions from the query log', () => {
  beforeEach(() => {
    vi.mocked(suggestionRepository.insertQuerySuggestions).mockClear();
    vi.mocked(suggestionRepository.setQuerySuggestionStatus).mockClear();
  });

  it('takes the most run SELECT shapes up to the setting, skipping shapes already suggested', () => {
    const picked = pickSuggestionShapes([orders, update, top, known, rare], new Set([known.queryHash]), 3);
    expect(picked.map((item) => item.queryText)).toEqual([top.queryText, orders.queryText]);
  });

  it('sends only the numbered shapes to the model', () => {
    expect(buildSuggestionUserContent([top, orders])).toBe(`1. ${top.queryText}\n\n2. ${orders.queryText}`);
  });

  it('asks the cheapest model, stores a pending suggestion per answered shape, and skips verified shapes', async () => {
    vi.mocked(queryPatternRepository.listQueryPatterns).mockResolvedValue([orders, update, top, known, verifiedShape, rare]);
    vi.mocked(suggestionRepository.suggestedHashes).mockResolvedValue(new Set([known.queryHash]));
    const ask = vi.fn(async (_system: string, content: string) => {
      expect(content).not.toContain('UPDATE');
      return { questions: [{ index: 1, question: 'How many orders are there?' }, { index: 2, question: 'What did a given customer order?' }] };
    });
    const result = await suggestVerifiedQueries({
      dataSourceId: 'ds', runId: 9, settings: withLog, ladder: [route], emit: async () => undefined, ask,
      // Saved with a value in place of ?: the same shape once normalized.
      listVerifiedSql: async () => [verified('SELECT id FROM products WHERE price > 10')],
    });
    expect(normalizeQueryText('SELECT id FROM products WHERE price > 10')).toBe(verifiedShape.queryText);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][2]).toBe(route);
    expect(result).toEqual({ considered: 2, suggested: 2, failed: 0 });
    expect(vi.mocked(suggestionRepository.insertQuerySuggestions).mock.calls[0]).toEqual(['ds', 9, [
      { queryHash: top.queryHash, queryText: top.queryText, questionText: 'How many orders are there?', executions: 900 },
      { queryHash: orders.queryHash, queryText: orders.queryText, questionText: 'What did a given customer order?', executions: 500 },
    ]]);
  });

  it('does nothing when the log is off, the setting is 0 or there is no model', async () => {
    const ask = vi.fn();
    const base = { dataSourceId: 'ds', runId: 1, ladder: [route], emit: async () => undefined, ask, listVerifiedSql: async () => [] };
    await suggestVerifiedQueries({ ...base, settings: DEFAULT_DB_ENRICHMENT_SETTINGS });
    await suggestVerifiedQueries({ ...base, settings: { ...withLog, queryLog: { ...withLog.queryLog, suggestQuestions: 0 } } });
    await suggestVerifiedQueries({ ...base, settings: withLog, ladder: [] });
    expect(ask).not.toHaveBeenCalled();
  });

  it('finds a ? the log left, but not one inside a string, a quoted name or a comment', () => {
    expect(sqlHasValuePlaceholder('SELECT * FROM t WHERE id = ?')).toBe(true);
    expect(sqlHasValuePlaceholder("SELECT '?' AS q, [a?] FROM t -- why?\nWHERE id = 4 /* ? */")).toBe(false);
  });

  it('approves only filled-in SQL, saves it as a verified query and marks the suggestion approved', async () => {
    vi.mocked(suggestionRepository.getQuerySuggestion).mockResolvedValue({
      id: 3, dataSourceId: 'ds', queryHash: orders.queryHash, sql: orders.queryText, question: 'q', executions: 500,
      status: 'pending', verifiedQueryId: null, createdAt: null,
    });
    const saveVerifiedQuery = vi.fn().mockResolvedValue({ id: 77 });
    await expect(approveQuerySuggestion({ dataSourceId: 'ds', id: 3, questionText: 'Orders of a customer', sql: orders.queryText }, 5, { saveVerifiedQuery }))
      .rejects.toThrow('in place of each ?');
    expect(saveVerifiedQuery).not.toHaveBeenCalled();

    const sql = 'SELECT * FROM orders WHERE customer_id = 42';
    const result = await approveQuerySuggestion({ dataSourceId: 'ds', id: 3, questionText: 'Orders of customer 42', sql }, 5, { saveVerifiedQuery });
    expect(saveVerifiedQuery).toHaveBeenCalledWith({ questionText: 'Orders of customer 42', dataSourceId: 'ds', sql });
    expect(result.verifiedQueryId).toBe(77);
    expect(suggestionRepository.setQuerySuggestionStatus).toHaveBeenCalledWith(3, 'approved', { userId: 5, verifiedQueryId: 77, questionText: 'Orders of customer 42' });
  });

  it('rejects a pending suggestion once', async () => {
    vi.mocked(suggestionRepository.getQuerySuggestion).mockResolvedValueOnce({
      id: 4, dataSourceId: 'ds', queryHash: 'h', sql: 's', question: 'q', executions: 1, status: 'pending', verifiedQueryId: null, createdAt: null,
    });
    await rejectQuerySuggestion('ds', 4, 5);
    expect(suggestionRepository.setQuerySuggestionStatus).toHaveBeenCalledWith(4, 'rejected', { userId: 5 });
    vi.mocked(suggestionRepository.getQuerySuggestion).mockResolvedValueOnce({
      id: 4, dataSourceId: 'ds', queryHash: 'h', sql: 's', question: 'q', executions: 1, status: 'rejected', verifiedQueryId: null, createdAt: null,
    });
    await expect(rejectQuerySuggestion('ds', 4, 5)).rejects.toThrow('already rejected');
  });
});
