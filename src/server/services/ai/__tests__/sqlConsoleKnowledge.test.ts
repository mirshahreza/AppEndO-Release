import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentSearchHit } from '../../../../shared/api/contracts/db-enrichment';
import type { DataSourcesService } from '../../data-sources.service';
import {
  checkSql,
  describeSqlCheck,
  explainSqlFor,
  knownObjectNames,
  rankObjectsFromHits,
  runSqlConsoleTool,
  sqlConsoleToolsFor,
  type QueryableObject,
  type SqlConsoleToolContext,
} from '../sqlConsoleKnowledge';

vi.mock('../../db-enrichment/dbEnrichmentIndex', () => ({
  searchDbEnrichmentIndex: vi.fn(async () => ({
    mode: 'hybrid',
    hits: [{ kind: 'column', objectType: 'TABLE', objectName: 'orders', columnName: 'total', term: null, text: 'orders.total — The order amount.', score: 0.8, lexical: 0.5, semantic: 0.9 }],
  })),
}));
vi.mock('../../data-api/edgeModelStore', () => ({ listEdgeModels: () => [] }));
const createQuestion = vi.hoisted(() => vi.fn(async () => ({ id: 41, created: true })));
vi.mock('../../../domain/db-enrichment/dbEnrichmentRepository', () => ({ createQuestion }));

const QUERYABLE: QueryableObject[] = [
  { name: 'orders', objectType: 'TABLE' },
  { name: 'customers', objectType: 'TABLE' },
  { name: 'v_sales', objectType: 'VIEW' },
];

const hit = (patch: Partial<DbEnrichmentSearchHit>): DbEnrichmentSearchHit => ({
  kind: 'object', objectType: 'TABLE', objectName: 'orders', columnName: null, term: null, text: '', score: 0.5, lexical: 0, semantic: 0.5, ...patch,
});

const fakeService = (execute: ReturnType<typeof vi.fn> = vi.fn(async () => ({ body: { success: true, data: [], count: 0, truncated: false } }))) => ({
  executeDataSourceQuery: execute,
  listObjectFields: vi.fn(async () => ({ body: { items: [
    { name: 'id', dataType: 'int', isPrimaryKey: true, nullable: false },
    { name: 'status', dataType: 'varchar', isPrimaryKey: false, nullable: true },
    { name: 'email', dataType: 'varchar', isPrimaryKey: false, nullable: true },
  ] } })),
  listObjectRelations: vi.fn(async () => ({ body: { data: { relations: [{ fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' }] } } })),
}) as unknown as DataSourcesService & { executeDataSourceQuery: ReturnType<typeof vi.fn> };

const context = (patch: Partial<SqlConsoleToolContext> = {}): SqlConsoleToolContext => ({
  dataSourcesService: fakeService(),
  dataSourceId: 'ds-1',
  dialect: 'SQL Server',
  queryable: QUERYABLE,
  allowWrite: false,
  privacy: { local: true, sampleDataAllowed: true },
  settings: DEFAULT_DB_ENRICHMENT_SETTINGS,
  knowledgeByObject: new Map([['TABLE:orders', {
    objectType: 'TABLE', objectName: 'orders', tablePurpose: 'Customer orders.', tableConfidence: 0.9,
    columns: [{ columnName: 'status', meaning: 'Where the order stands.', confidence: 0.9, valueGlossary: [{ value: 'O', meaning: 'open' }] }],
  } as never]]),
  ...patch,
});

describe('#112 Phase 5b — schema linking', () => {
  it('ranks objects by their best hit; a column counts a little less; terms and unknown objects are left out', () => {
    const ranked = rankObjectsFromHits([
      hit({ objectName: 'customers', score: 0.6 }),
      hit({ kind: 'column', objectName: 'orders', columnName: 'total', score: 0.7 }),
      hit({ kind: 'term', objectType: null, objectName: null, term: 'Sale', score: 0.99 }),
      hit({ objectName: 'gone_table', score: 0.95 }),
      hit({ objectType: 'VIEW', objectName: 'v_sales', score: 0.2 }),
    ], QUERYABLE);
    expect(ranked.map((item) => item.name)).toEqual(['orders', 'customers', 'v_sales']);
  });
});

describe('#112 Phase 5b — checking SQL', () => {
  it('explains per dialect', () => {
    expect(explainSqlFor('SQLite', 'SELECT 1')).toBe('EXPLAIN QUERY PLAN SELECT 1');
    expect(explainSqlFor('PostgreSQL', 'SELECT 1')).toBe('EXPLAIN SELECT 1');
    expect(explainSqlFor('Oracle', 'SELECT 1')).toBeNull();
  });

  it('asks the database for the plan of a read and reports names it does not know', async () => {
    const service = fakeService();
    const check = await checkSql({
      dataSourcesService: service, dataSourceId: 'ds-1', dialect: 'SQL Server',
      sql: 'WITH recent AS (SELECT id FROM orders) SELECT TOP 5 r.id FROM recent r JOIN dbo.invoices i ON i.id = r.id;',
      allowWrite: false, knownObjects: knownObjectNames(QUERYABLE),
    });
    expect(check.ok).toBe(true);
    expect(check.checked).toBe('explain');
    expect(check.unknownTables).toEqual(['invoices']);
    expect(service.executeDataSourceQuery).toHaveBeenCalledWith({
      dataSourceId: 'ds-1',
      sql: 'EXPLAIN WITH recent AS (SELECT id FROM orders) SELECT TOP 5 r.id FROM recent r JOIN dbo.invoices i ON i.id = r.id',
    });
  });

  it('fails with the database message when the plan fails', async () => {
    const service = fakeService(vi.fn(async () => { throw new Error("Invalid column name 'totl'."); }));
    const check = await checkSql({
      dataSourcesService: service, dataSourceId: 'ds-1', dialect: 'SQL Server',
      sql: 'SELECT totl FROM orders', allowWrite: false, knownObjects: knownObjectNames(QUERYABLE),
    });
    expect(check.ok).toBe(false);
    expect(describeSqlCheck(check)).toBe("Failed: Database: Invalid column name 'totl'.");
  });

  it('never explains or runs a write or a procedure call; a write is only parsed', async () => {
    const service = fakeService();
    const write = await checkSql({
      dataSourcesService: service, dataSourceId: 'ds-1', dialect: 'PostgreSQL',
      sql: "UPDATE ghosts SET status = 'x' WHERE id = 1", allowWrite: true, knownObjects: knownObjectNames(QUERYABLE),
    });
    expect(write).toMatchObject({ ok: false, checked: 'parse', unknownTables: ['ghosts'] });
    const call = await checkSql({
      dataSourcesService: service, dataSourceId: 'ds-1', dialect: 'SQL Server',
      sql: 'EXEC usp_close 1', allowWrite: false, knownObjects: knownObjectNames(QUERYABLE),
    });
    expect(call.checked).not.toBe('explain');
    expect(service.executeDataSourceQuery).not.toHaveBeenCalled();
  });

  it('refuses what the console refuses, before anything else', async () => {
    const check = await checkSql({
      dataSourcesService: fakeService(), dataSourceId: 'ds-1', dialect: 'SQL Server',
      sql: 'DELETE FROM orders', allowWrite: false, knownObjects: new Set(),
    });
    expect(check).toMatchObject({ ok: false, checked: 'none' });
  });
});

describe('#112 Phase 5b — lookups', () => {
  it('describes a table with its columns, meanings, coded values and foreign keys', async () => {
    const text = await runSqlConsoleTool(context(), { id: '1', name: 'describe_object', args: { name: 'dbo.orders' } });
    expect(text).toContain('TABLE orders');
    expect(text).toContain('Purpose: Customer orders.');
    expect(text).toContain('- status: varchar null — Where the order stands. values: O=open');
    expect(text).toContain('Foreign keys: orders.customer_id -> customers.id');
  });

  it('samples the most frequent values, but never a sensitive column or when samples may not be sent', async () => {
    const service = fakeService(vi.fn(async () => ({ body: { data: [{ value: 'O', frequency: 12 }] } })));
    const sample = await runSqlConsoleTool(context({ dataSourcesService: service }), { id: '1', name: 'sample_values', args: { table: 'orders', column: 'STATUS' } });
    expect(sample).toBe('Most frequent values of orders.status (value, frequency): [{"value":"O","frequency":12}]');
    expect(service.executeDataSourceQuery).toHaveBeenCalledWith({
      dataSourceId: 'ds-1',
      sql: 'SELECT TOP 20 status AS value, COUNT(*) AS frequency FROM orders WHERE status IS NOT NULL GROUP BY status ORDER BY COUNT(*) DESC',
    });
    expect(await runSqlConsoleTool(context(), { id: '2', name: 'sample_values', args: { table: 'orders', column: 'email' } })).toBe('Not available: email looks sensitive.');
    expect(await runSqlConsoleTool(context({ privacy: { local: false, sampleDataAllowed: false } }), { id: '3', name: 'sample_values', args: { table: 'orders', column: 'status' } }))
      .toBe('Not available: sample data may not be sent to this model.');
  });

  it('searches the knowledge, and answers an unknown table or tool in words', async () => {
    expect(await runSqlConsoleTool(context(), { id: '1', name: 'search_knowledge', args: { query: 'order amount' } })).toBe('[column] orders.total — The order amount.');
    expect(await runSqlConsoleTool(context(), { id: '2', name: 'describe_object', args: { name: 'nope' } })).toBe('Unknown table or view "nope".');
    expect(await runSqlConsoleTool(context(), { id: '3', name: 'drop_everything', args: {} })).toBe('Unknown tool "drop_everything".');
  });
});

describe('#112 Phase 5c — report_ambiguity', () => {
  it('is offered only when the settings allow it', () => {
    expect(sqlConsoleToolsFor(DEFAULT_DB_ENRICHMENT_SETTINGS).map((tool) => tool.name)).toContain('report_ambiguity');
    const off = { ...DEFAULT_DB_ENRICHMENT_SETTINGS, sqlConsole: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.sqlConsole, reportAmbiguities: false } };
    expect(sqlConsoleToolsFor(off).map((tool) => tool.name)).not.toContain('report_ambiguity');
  });

  it('turns an unclear column into a review question quoting the request, with the real column name', async () => {
    createQuestion.mockClear();
    const ctx = context({ prompt: 'open orders last week', reportedQuestionIds: [] });
    const out = await runSqlConsoleTool(ctx, { id: 'c1', name: 'report_ambiguity', args: { table: 'ORDERS', column: 'STATUS', kind: 'value_glossary', question: 'What does status O mean?', candidates: ['open', ''] } });

    expect(out).toContain('Reported for review');
    expect(createQuestion).toHaveBeenCalledWith(expect.objectContaining({
      dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'orders', columnName: 'status', kind: 'value_glossary',
      question: 'What does status O mean?', candidates: ['open'],
      reason: ['Unclear to the SQL Console assistant, asked: "open orders last week"'],
    }));
    expect(ctx.reportedQuestionIds).toEqual([41]);
  });

  it('refuses unknown names, a column kind without a column, and more than three per request', async () => {
    createQuestion.mockClear();
    const ctx = context({ reportedQuestionIds: [] });
    const call = (args: Record<string, unknown>) => runSqlConsoleTool(ctx, { id: 'c', name: 'report_ambiguity', args });
    expect(await call({ table: 'nope', kind: 'table_purpose', question: 'q' })).toContain('Unknown table');
    expect(await call({ table: 'orders', column: 'nope', kind: 'column_meaning', question: 'q' })).toContain('Unknown column');
    expect(await call({ table: 'orders', kind: 'column_meaning', question: 'q' })).toContain('Give the column');
    expect(await call({ table: 'orders', kind: 'bogus', question: 'q' })).toContain('kind must be');
    expect(createQuestion).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i += 1) await call({ table: 'orders', kind: 'table_purpose', question: `q${i}` });
    expect(await call({ table: 'orders', kind: 'table_purpose', question: 'q4' })).toContain('Enough was reported');
    expect(createQuestion).toHaveBeenCalledTimes(3);
  });
});
