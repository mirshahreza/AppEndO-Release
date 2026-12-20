import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../../server-function.service';
import { buildQueryPatterns, executionsByObject, normalizeQueryText, readQueryLog, statementKindOf } from '../dbEnrichmentQueryLog';
import { buildQueryLogPlans } from '../dbEnrichmentQueryLogSql';
import { DbEnrichmentResourceTracker } from '../dbEnrichmentResources';

const enabled = { ...DEFAULT_DB_ENRICHMENT_SETTINGS, queryLog: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.queryLog, enabled: true } };
const names = new Map([['orders', 'Orders'], ['customers', 'Customers']]);

describe('normalizeQueryText', () => {
  it('replaces every literal, parameter and comment', () => {
    expect(normalizeQueryText("SELECT * FROM Orders /* hi */ WHERE id = 42 AND code = N'A''b' AND x = @p1 -- tail\nAND d = '2026-01-01'"))
      .toBe('SELECT * FROM Orders WHERE id = ? AND code = ? AND x = ? AND d = ?');
    expect(normalizeQueryText('SELECT * FROM orders WHERE id = $1 AND v = 0x1F AND r = 1.5e3;')).toBe('SELECT * FROM orders WHERE id = ? AND v = ? AND r = ?');
  });

  it('keeps names with digits and @@globals, and collapses value lists', () => {
    expect(normalizeQueryText('SELECT t1.col2, @@ROWCOUNT FROM orders t1 WHERE id IN (1, 2, 3)')).toBe('SELECT t1.col2, @@ROWCOUNT FROM orders t1 WHERE id IN (?)');
    expect(normalizeQueryText('INSERT INTO orders (a, b) VALUES (1, 2), (3, 4)')).toBe('INSERT INTO orders (a, b) VALUES (?)');
  });

  it('drops the parameter list SQL Server puts before a parameterized query', () => {
    expect(normalizeQueryText('(@P1 nvarchar(40),@P2 int)SELECT * FROM orders WHERE a = @P1 AND b = @P2')).toBe('SELECT * FROM orders WHERE a = ? AND b = ?');
    expect(normalizeQueryText('(@1 nvarchar(4000))UPDATE [orders] SET [a]=@0,[b]=@12 WHERE [id] = @1')).toBe('UPDATE [orders] SET [a]=?,[b]=? WHERE [id] = ?');
  });
});

describe('statementKindOf', () => {
  it('reads the statement kind, past WITH', () => {
    expect(statementKindOf('SELECT 1')).toBe('SELECT');
    expect(statementKindOf('WITH x AS (SELECT ?) SELECT * FROM x')).toBe('SELECT');
    expect(statementKindOf('WITH x AS (SELECT ?) DELETE FROM orders')).toBe('DELETE');
    expect(statementKindOf('update orders set a = ?')).toBe('UPDATE');
    expect(statementKindOf('EXEC usp_x ?')).toBe('OTHER');
  });
});

describe('buildQueryPatterns', () => {
  it('merges queries that differ only in literals, keeps joins between known tables, and caps the count', () => {
    const patterns = buildQueryPatterns([
      { text: 'SELECT * FROM orders o JOIN customers c ON o.customer_id = c.id WHERE o.id = 1', executions: 10, avgMs: 1, lastRun: null },
      { text: 'SELECT * FROM orders o JOIN customers c ON o.customer_id = c.id WHERE o.id = 2', executions: 30, avgMs: 3, lastRun: new Date('2026-01-01') },
      { text: 'SELECT * FROM unknown_table', executions: 99, avgMs: 1, lastRun: null },
      { text: 'SELECT * FROM customers', executions: 5, avgMs: null, lastRun: null },
    ], names, 'query_store', 10);
    expect(patterns).toHaveLength(2);
    expect(patterns[0]).toMatchObject({
      executions: 40,
      avgDurationMs: 2.5,
      tables: ['Orders', 'Customers'],
      joins: [{ leftTable: 'Orders', leftColumn: 'customer_id', rightTable: 'Customers', rightColumn: 'id' }],
      statementKind: 'SELECT',
    });
    expect(patterns[1]).toMatchObject({ executions: 5, avgDurationMs: null });
    expect(buildQueryPatterns([
      { text: 'SELECT * FROM orders', executions: 1, avgMs: null, lastRun: null },
      { text: 'SELECT * FROM customers', executions: 2, avgMs: null, lastRun: null },
    ], names, 'x', 1).map((pattern) => pattern.tables)).toEqual([['Customers']]);
    expect(executionsByObject(patterns)).toEqual(new Map([['orders', 40], ['customers', 45]]));
  });
});

describe('readQueryLog', () => {
  const read = (edgeDbQuery: EdgeDbQueryFn, dialect: 'SQL Server' | 'PostgreSQL' | 'MySQL' | 'SQLite', settings = enabled) => {
    const resources = new DbEnrichmentResourceTracker();
    return readQueryLog({ edgeDbQuery, context: { dataSourceId: 'ds' }, dialect, settings, objectNames: names, resources })
      .then((reading) => ({ reading, status: resources.get('queryLog') }));
  };

  it('says SQLite has no log', async () => {
    const { reading, status } = await read(vi.fn() as unknown as EdgeDbQueryFn, 'SQLite');
    expect(reading.read).toBe(false);
    expect(status).toMatchObject({ state: 'skipped', reason: 'not_supported_for_dialect' });
  });

  it('reports pg_stat_statements as not enabled on the server when it is missing', async () => {
    const edge = vi.fn(async () => { throw new Error('relation "pg_stat_statements" does not exist'); }) as unknown as EdgeDbQueryFn;
    const { status } = await read(edge, 'PostgreSQL');
    expect(status).toMatchObject({ state: 'skipped', reason: 'not_enabled_on_server' });
  });

  it('tries the older pg_stat_statements column name when the newer one is missing', async () => {
    const edge = vi.fn(async (sql: string) => {
      if (sql.includes('mean_exec_time')) throw new Error('column "mean_exec_time" does not exist');
      return { data: [{ query_text: 'SELECT * FROM orders WHERE id = $1', executions: '12', avg_ms: 1.5, last_run: null }], count: 1 };
    }) as unknown as EdgeDbQueryFn;
    const { reading, status } = await read(edge, 'PostgreSQL');
    expect(status).toMatchObject({ state: 'used', count: 1 });
    expect(reading.patterns[0]).toMatchObject({ queryText: 'SELECT * FROM orders WHERE id = ?', executions: 12, logSource: 'pg_stat_statements' });
  });

  it('builds bounded, read-only log queries that read past the cap (catalog queries are dropped later)', () => {
    const [plan] = buildQueryLogPlans('MySQL', { maxQueries: 50, windowDays: 7 });
    expect(plan.sql).toContain('LIMIT 250');
    expect(plan.sql).toContain('INTERVAL 7 DAY');
    expect(plan.sql.trimStart().toUpperCase().startsWith('SELECT')).toBe(true);
    const sqlServer = buildQueryLogPlans('SQL Server', { maxQueries: 99999, windowDays: 0 });
    expect(sqlServer[0].sql).toContain('TOP (25000)');
    expect(sqlServer[0].sql).toContain('is_internal_query = 0');
    expect(sqlServer[0].sql).toContain('DATEADD(day, -1,');
  });
});
