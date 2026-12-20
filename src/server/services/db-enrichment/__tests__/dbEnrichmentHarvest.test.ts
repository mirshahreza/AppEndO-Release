import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../../shared/api/contracts/db-enrichment';
import type { DataSourcesService } from '../../data-sources.service';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import * as queryPatternRepository from '../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import { harvestDataSource } from '../dbEnrichmentHarvest';
import { DbEnrichmentResourceTracker } from '../dbEnrichmentResources';
import { buildDefinitionsSql, buildProfileStatsSql, buildTopValuesSql, quoteIdentifier, toHarvestDialect } from '../dbEnrichmentHarvestSql';

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  syncObjectItems: vi.fn().mockResolvedValue({ changed: true, missingProfile: true }),
  removeMissingObjects: vi.fn().mockResolvedValue(0),
  relationItemName: (edge: { fromColumn: string; toTable: string; toColumn: string }) => `${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`,
}));

vi.mock('../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository', () => ({
  replaceQueryPatterns: vi.fn().mockResolvedValue(undefined),
}));

const field = (name: string, dataType: string, isPrimaryKey = false) => ({ name, dataType, isPrimaryKey, nullable: !isPrimaryKey, suggestedFieldType: 'string' as const });

const FIELDS: Record<string, ReturnType<typeof field>[]> = {
  orders: [field('id', 'int', true), field('customer_id', 'int'), field('created_at', 'datetime'), field('state', 'int')],
  customers: [field('id', 'int', true), field('full_name', 'nvarchar')],
  tmp_orders: [field('id', 'int', true)],
  v_open_orders: [field('id', 'int')],
  usp_close_order: [field('@order_id', 'int')],
};

const makeService = () => ({
  listSchemaCatalog: vi.fn().mockResolvedValue({
    body: { catalog: { TABLE: ['orders', 'customers', 'tmp_orders'], VIEW: ['v_open_orders'], PROCEDURE: ['usp_close_order'], FUNCTION: [] } },
  }),
  listObjectFields: vi.fn().mockImplementation(async (_ds: string, _type: string, name: string) => ({ body: { items: FIELDS[name] ?? [] } })),
  listObjectRelations: vi.fn().mockImplementation(async (_ds: string, _type: string, name: string) => ({
    body: {
      data: {
        relations: name === 'orders' || name === 'customers'
          ? [{ fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' }]
          : [],
      },
    },
  })),
});

/** A SQL Server login that may read everything except procedure definitions. */
const makeEdgeQuery = (options: { commentsFail?: boolean } = {}): EdgeDbQueryFn => vi.fn(async (sql: string) => {
  if (sql.includes('sys.sql_modules m\n') || sql.includes('FROM sys.sql_modules m')) {
    return { data: [{ object_name: 'v_open_orders', object_kind: 'VIEW', definition: 'CREATE VIEW v_open_orders AS SELECT id FROM orders WHERE state = 1' }], count: 1 };
  }
  if (sql.includes('sys.triggers')) {
    return { data: [{ trigger_name: 'trg_orders_audit', table_name: 'orders', definition: 'CREATE TRIGGER trg_orders_audit ON orders AFTER UPDATE AS INSERT INTO customers DEFAULT VALUES' }], count: 1 };
  }
  if (sql.includes('sys.partitions')) {
    return { data: [{ object_name: 'orders', row_count: 50000 }, { object_name: 'customers', row_count: '900' }], count: 2 };
  }
  if (sql.includes('MS_Description')) {
    if (options.commentsFail) throw new Error('The SELECT permission was denied on the object extended_properties.');
    return { data: [{ object_name: 'customers', column_name: null, comment: 'People who buy.' }, { object_name: 'orders', column_name: 'state', comment: '1 open, 2 closed' }], count: 2 };
  }
  return { data: [], count: 0 };
}) as EdgeDbQueryFn;

const harvest = async (
  edgeDbQuery: EdgeDbQueryFn,
  resources = new DbEnrichmentResourceTracker(),
  settings = DEFAULT_DB_ENRICHMENT_SETTINGS,
) => {
  const objects = await harvestDataSource({
    dataSourcesService: makeService() as unknown as DataSourcesService,
    edgeDbQuery,
    dataSourceId: 'ds-1',
    sourceType: 'SQL Server',
    settings,
    runId: 3,
    resources,
    emit: async () => undefined,
  });
  return { objects, resources };
};

const syncedItems = (objectName: string) => vi.mocked(itemRepository.syncObjectItems).mock.calls
  .find(([input]) => input.objectName === objectName)?.[0];

describe('harvestDataSource', () => {
  beforeEach(() => vi.clearAllMocks());

  it('harvests every object type, triggers included, with definitions and row counts', async () => {
    const { objects } = await harvest(makeEdgeQuery());
    const byName = new Map(objects.map((object) => [object.objectName, object]));
    expect([...byName.keys()].sort()).toEqual(['customers', 'orders', 'tmp_orders', 'trg_orders_audit', 'usp_close_order', 'v_open_orders']);
    expect(byName.get('v_open_orders')?.definition).toContain('FROM orders');
    expect(byName.get('trg_orders_audit')).toMatchObject({ objectType: 'TRIGGER', parentObject: 'orders' });
    expect(byName.get('usp_close_order')?.parameters.map((parameter) => parameter.name)).toEqual(['@order_id']);
    expect(byName.get('orders')?.rowCount).toBe(50000);
    expect(byName.get('customers')?.rowCount).toBe(900);
  });

  it('finds dependencies in definitions and the inverse "used by"', async () => {
    const { objects } = await harvest(makeEdgeQuery());
    const byName = new Map(objects.map((object) => [object.objectName, object]));
    expect(byName.get('v_open_orders')?.dependsOn).toEqual([{ objectType: 'TABLE', objectName: 'orders' }]);
    expect(byName.get('trg_orders_audit')?.dependsOn.map((ref) => ref.objectName).sort()).toEqual(['customers', 'orders']);
    expect(byName.get('orders')?.usedBy.map((ref) => ref.objectName).sort()).toEqual(['trg_orders_audit', 'v_open_orders']);
  });

  it('ranks a referenced, large table above an unreferenced one', async () => {
    const { objects } = await harvest(makeEdgeQuery());
    const importance = (name: string) => objects.find((object) => object.objectName === name)?.importance ?? 0;
    expect(importance('customers')).toBeGreaterThan(importance('tmp_orders'));
    expect(importance('orders')).toBeGreaterThan(importance('tmp_orders'));
  });

  it('marks objects matching an out-of-scope pattern', async () => {
    const { objects } = await harvest(makeEdgeQuery());
    expect(objects.find((object) => object.objectName === 'tmp_orders')?.outOfScope).toBe(true);
    expect(objects.find((object) => object.objectName === 'orders')?.outOfScope).toBe(false);
  });

  it('uses comments already in the database, templates for self-describing columns, and pending for the rest', async () => {
    await harvest(makeEdgeQuery());
    const orders = syncedItems('orders')!;
    const byName = new Map(orders.items.map((entry) => [`${entry.itemKind}:${entry.itemName}`, entry]));
    expect(byName.get('COLUMN:state')).toMatchObject({ description: '1 open, 2 closed', confidenceBasis: 'existing_comment', status: 'inferred' });
    expect(byName.get('COLUMN:id')).toMatchObject({ confidenceBasis: 'template', status: 'inferred' });
    expect(byName.get('COLUMN:created_at')).toMatchObject({ confidenceBasis: 'template' });
    expect(byName.get('COLUMN:customer_id')).toMatchObject({ status: 'pending', description: null });
    expect(byName.get('RELATION:customer_id->customers.id')).toMatchObject({ confidence: 1 });
    expect(syncedItems('customers')!.items.find((entry) => entry.itemKind === 'OBJECT')).toMatchObject({
      description: 'People who buy.',
      confidenceBasis: 'existing_comment',
    });
  });

  it('gives every object a stable definition hash', async () => {
    const first = (await harvest(makeEdgeQuery())).objects.map((object) => object.definitionHash);
    const second = (await harvest(makeEdgeQuery())).objects.map((object) => object.definitionHash);
    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(first.length);
  });

  it('reports each optional source: partial definitions, and a permission failure on comments', async () => {
    const { resources } = await harvest(makeEdgeQuery({ commentsFail: true }));
    expect(resources.get('definitions')).toMatchObject({ state: 'partial', reason: 'no_permission', count: 1 });
    expect(resources.get('existingComments')).toMatchObject({ state: 'failed', reason: 'no_permission' });
    expect(resources.get('triggers')).toMatchObject({ state: 'used', count: 1 });
    expect(resources.get('rowCounts')).toMatchObject({ state: 'used' });
  });

  it('removes objects that left the database', async () => {
    await harvest(makeEdgeQuery());
    expect(itemRepository.removeMissingObjects).toHaveBeenCalledWith('ds-1', expect.arrayContaining([
      expect.objectContaining({ objectName: 'orders' }),
    ]));
  });

  it('leaves the query log alone unless it is turned on, and clears what an earlier reading stored', async () => {
    const { resources, objects } = await harvest(makeEdgeQuery());
    expect(resources.get('queryLog')).toMatchObject({ state: 'skipped', reason: 'disabled_in_settings' });
    expect(queryPatternRepository.replaceQueryPatterns).toHaveBeenCalledWith('ds-1', 3, []);
    expect(objects.every((object) => object.queryExecutions === 0)).toBe(true);
  });

  it('reads Query Store when it is on: shapes without literals, executions per table, and importance', async () => {
    const base = makeEdgeQuery();
    const edge = vi.fn(async (sql: string, params: unknown[], context: unknown) => {
      if (sql.includes('database_query_store_options')) return { data: [{ state: 'READ_WRITE' }], count: 1 };
      if (sql.includes('sys.query_store_runtime_stats')) {
        return {
          data: [
            { query_text: "SELECT * FROM tmp_orders WHERE id = 42 AND note = N'secret'", executions: 900, avg_ms: 2, last_run: new Date('2026-12-01') },
            { query_text: "SELECT * FROM tmp_orders WHERE id = 7 AND note = 'x'", executions: 100, avg_ms: 4, last_run: new Date('2026-12-02') },
            { query_text: 'SELECT name FROM sys.objects', executions: 5000, avg_ms: 1, last_run: null },
          ],
          count: 3,
        };
      }
      return base(sql, params as never, context as never);
    }) as EdgeDbQueryFn;
    const settings = { ...DEFAULT_DB_ENRICHMENT_SETTINGS, queryLog: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.queryLog, enabled: true } };
    const off = await harvest(makeEdgeQuery());
    const { objects, resources } = await harvest(edge, new DbEnrichmentResourceTracker(), settings);
    expect(resources.get('queryLog')).toMatchObject({ state: 'used', count: 1 });
    const stored = vi.mocked(queryPatternRepository.replaceQueryPatterns).mock.calls.at(-1)![2];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ queryText: 'SELECT * FROM tmp_orders WHERE id = ? AND note = ?', executions: 1000, avgDurationMs: 2.2, tables: ['tmp_orders'], logSource: 'query_store' });
    expect(stored[0].queryText).not.toContain('secret');
    const tmp = objects.find((object) => object.objectName === 'tmp_orders')!;
    expect(tmp.queryExecutions).toBe(1000);
    expect(tmp.importance).toBeGreaterThan(off.objects.find((object) => object.objectName === 'tmp_orders')!.importance);
  });

  it('falls back to the plan cache when Query Store is off, and says why when that is refused too', async () => {
    const base = makeEdgeQuery();
    const edge = vi.fn(async (sql: string, params: unknown[], context: unknown) => {
      if (sql.includes('database_query_store_options')) return { data: [{ state: 'OFF' }], count: 1 };
      if (sql.includes('sys.dm_exec_query_stats')) throw new Error('VIEW SERVER STATE permission was denied on object server.');
      return base(sql, params as never, context as never);
    }) as EdgeDbQueryFn;
    const settings = { ...DEFAULT_DB_ENRICHMENT_SETTINGS, queryLog: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.queryLog, enabled: true } };
    const { resources, objects } = await harvest(edge, new DbEnrichmentResourceTracker(), settings);
    expect(resources.get('queryLog')).toMatchObject({ state: 'failed', reason: 'no_permission' });
    expect(resources.get('queryLog')?.detail).toContain('Query Store is off');
    expect(queryPatternRepository.replaceQueryPatterns).not.toHaveBeenCalled();
    expect(objects.every((object) => object.queryExecutions === 0)).toBe(true);
  });
});

describe('harvest SQL', () => {
  it('knows the four dialects only', () => {
    expect(toHarvestDialect('SQL Server')).toBe('SQL Server');
    expect(toHarvestDialect('Oracle')).toBeNull();
    expect(buildDefinitionsSql('SQLite')).toContain('sqlite_master');
  });

  it('refuses identifiers that cannot be quoted safely', () => {
    expect(quoteIdentifier('SQL Server', 'orders')).toBe('[orders]');
    expect(quoteIdentifier('SQL Server', 'bad]name')).toBeNull();
    expect(quoteIdentifier('PostgreSQL', 'bad"name')).toBeNull();
    expect(quoteIdentifier('MySQL', 'order items')).toBe('`order items`');
  });

  it('builds one bounded statistics query per table, skipping distinct counts on text blobs', () => {
    const plan = buildProfileStatsSql('SQL Server', 'orders', [
      { name: 'state', dataType: 'int' },
      { name: 'note', dataType: 'ntext' },
      { name: 'code', dataType: 'varchar' },
    ], 10000)!;
    expect(plan.sql).toContain('SELECT TOP (10000) * FROM [orders]');
    expect(plan.sql).toContain('COUNT(DISTINCT [state]) AS d_0');
    expect(plan.sql).not.toContain('COUNT(DISTINCT [note])');
    expect(plan.sql).toContain('MAX(LEN([code])) AS mx_2');
  });

  it('limits frequent values with LIMIT outside SQL Server', () => {
    expect(buildTopValuesSql('PostgreSQL', 'orders', 'state', 500, 40)).toMatch(/LIMIT 500\) s .* LIMIT 40$/);
  });
});
