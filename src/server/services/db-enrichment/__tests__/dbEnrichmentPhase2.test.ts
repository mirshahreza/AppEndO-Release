import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentSettings } from '../../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { HarvestedObject } from '../dbEnrichmentHarvest';
import { assertReadOnlyProbeSql, scanDefinition, stripCommentsAndStrings } from '../dbEnrichmentSqlScan';
import { buildInclusionProbeSql, buildOneRowProbeSql } from '../dbEnrichmentHarvestSql';
import {
  decideRelation,
  findDefinitionCandidates,
  findNameCandidates,
  mergeCandidates,
  relateDataSource,
  tableNameVariants,
} from '../dbEnrichmentRelations';
import { orderForDescribe } from '../dbEnrichmentOrdering';
import { DbEnrichmentProbeRunner } from '../dbEnrichmentProbe';
import { DbEnrichmentResourceTracker } from '../dbEnrichmentResources';
import { describeFromDefinition, findUngroundedNames, type DefinitionAnswer, type DefinitionDescribeContext } from '../dbEnrichmentDefinitionDescribe';

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  relationItemName: (edge: { fromColumn: string; toTable: string; toColumn: string }) => `${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`,
  listItemsForDataSource: vi.fn().mockResolvedValue([]),
  listItemsForObject: vi.fn().mockResolvedValue([]),
  syncInferredRelations: vi.fn().mockResolvedValue({ created: 0, updated: 0, removed: 0 }),
  updateItemMeaning: vi.fn().mockResolvedValue(true),
  patchItemDetails: vi.fn().mockResolvedValue(undefined),
}));

const settings: DbEnrichmentSettings = DEFAULT_DB_ENRICHMENT_SETTINGS;

const field = (name: string, dataType: string, isPrimaryKey = false) => ({ name, dataType, isPrimaryKey, nullable: !isPrimaryKey, suggestedFieldType: 'string' as const });

const object = (overrides: Partial<HarvestedObject> & Pick<HarvestedObject, 'objectType' | 'objectName'>): HarvestedObject => ({
  columns: [],
  parameters: [],
  relations: [],
  definition: null,
  parentObject: null,
  rowCount: null,
  comment: null,
  columnComments: new Map(),
  dependsOn: [],
  usedBy: [],
  incomingReferences: 0,
  queryExecutions: 0,
  importance: 0,
  outOfScope: false,
  definitionHash: 'h',
  changed: true,
  missingProfile: false,
  ...overrides,
});

const customers = object({ objectType: 'TABLE', objectName: 'base_customers', columns: [field('id', 'int', true), field('name', 'nvarchar')], importance: 0.6 });
const products = object({ objectType: 'TABLE', objectName: 'products', columns: [field('product_code', 'varchar', true), field('title', 'nvarchar')], importance: 0.3 });
const orders = object({
  objectType: 'TABLE',
  objectName: 'orders',
  columns: [field('id', 'int', true), field('customer_id', 'int'), field('product_code', 'varchar'), field('note', 'nvarchar'), field('warehouse_ref', 'int')],
  importance: 0.9,
});
const warehouses = object({ objectType: 'TABLE', objectName: 'warehouses', columns: [field('id', 'int', true)], importance: 0.1 });
const view = object({
  objectType: 'VIEW',
  objectName: 'v_orders',
  definition: `CREATE VIEW v_orders AS
    -- joins orders FROM nowhere
    SELECT o.id, w.id AS wid FROM dbo.orders AS o
    INNER JOIN [dbo].[warehouses] w ON o.warehouse_ref = w.id
    WHERE o.note <> 'FROM fake_table'`,
  dependsOn: [{ objectType: 'TABLE', objectName: 'orders' }, { objectType: 'TABLE', objectName: 'warehouses' }],
});

describe('#112 Phase 2 — definition scanner', () => {
  it('strips comments and string literals', () => {
    expect(stripCommentsAndStrings("SELECT 'a''b' -- x\n/* y */ FROM t")).toBe("SELECT ''  \n  FROM t");
  });

  it('reads tables, writes, aliases and joins, ignoring temp tables and comment text', () => {
    const scan = scanDefinition(`
      UPDATE o SET o.state = 2 FROM orders o JOIN base_customers c ON c.id = o.customer_id;
      INSERT INTO audit_log (x) SELECT 1;
      DELETE FROM #tmp;
      SELECT * FROM @rows;
      MERGE INTO stock AS s USING incoming i ON s.sku = i.sku WHEN MATCHED THEN UPDATE SET qty = 1;`);
    expect(scan.reads).toEqual(expect.arrayContaining(['orders', 'base_customers', 'incoming']));
    expect(scan.writes).toEqual(expect.arrayContaining(['orders', 'audit_log', 'stock']));
    expect(scan.writes).not.toContain('o');
    expect([...scan.reads, ...scan.writes]).not.toContain('#tmp');
    expect(scan.joins).toEqual(expect.arrayContaining([
      { leftTable: 'base_customers', leftColumn: 'id', rightTable: 'orders', rightColumn: 'customer_id' },
      { leftTable: 'stock', leftColumn: 'sku', rightTable: 'incoming', rightColumn: 'sku' },
    ]));
    const view = scanDefinition("SELECT * FROM a -- FROM ghost\nWHERE x = 'FROM fake'");
    expect(view.reads).toEqual(['a']);
  });

  it('lets only a single read-only SELECT through the probe guard', () => {
    expect(() => assertReadOnlyProbeSql('SELECT COUNT(*) AS checked FROM [orders]')).not.toThrow();
    expect(() => assertReadOnlyProbeSql('SELECT * FROM [delete]')).not.toThrow();
    expect(() => assertReadOnlyProbeSql('DELETE FROM orders')).toThrow();
    expect(() => assertReadOnlyProbeSql('SELECT 1; DROP TABLE orders')).toThrow();
    expect(() => assertReadOnlyProbeSql('SELECT * FROM t WHERE x = 1 -- c')).toThrow();
    expect(() => assertReadOnlyProbeSql('SELECT * INTO copy FROM orders')).toThrow();
    expect(() => assertReadOnlyProbeSql('SELECT dbo.fn() FROM t EXEC sp_who')).toThrow();
  });

  it('builds guarded probe queries per dialect', () => {
    const edge = { fromTable: 'orders', fromColumn: 'customer_id', toTable: 'base_customers', toColumn: 'id' };
    const sqlServer = buildInclusionProbeSql('SQL Server', edge, 500)!;
    expect(sqlServer).toContain('SELECT DISTINCT TOP (500) [customer_id]');
    expect(() => assertReadOnlyProbeSql(sqlServer)).not.toThrow();
    const postgres = buildInclusionProbeSql('PostgreSQL', edge, 500)!;
    expect(postgres).toContain('LIMIT 500');
    expect(() => assertReadOnlyProbeSql(postgres)).not.toThrow();
    expect(buildInclusionProbeSql('SQL Server', { ...edge, toTable: 'a]b' }, 10)).toBeNull();
    expect(buildOneRowProbeSql('SQL Server', 'v_orders')).toBe('SELECT TOP (1) * FROM [v_orders]');
  });
});

describe('#112 Phase 2 — relations', () => {
  it('derives the names a column could use for a table', () => {
    expect(tableNameVariants('base_customers')).toEqual(expect.arrayContaining(['basecustomers', 'customers', 'customer']));
    expect(tableNameVariants('categories')).toContain('category');
  });

  it('finds name candidates on matching types only, never on declared or own keys', () => {
    const candidates = findNameCandidates([customers, products, orders, warehouses]);
    const keys = candidates.map((edge) => `${edge.fromTable}.${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`);
    expect(keys).toEqual(expect.arrayContaining(['orders.customer_id->base_customers.id', 'orders.product_code->products.product_code']));
    expect(keys.some((key) => key.startsWith('orders.id'))).toBe(false);
    const declared = { ...orders, relations: [{ fromTable: 'orders', fromColumn: 'customer_id', toTable: 'base_customers', toColumn: 'id' }] };
    expect(findNameCandidates([customers, declared]).some((edge) => edge.fromColumn === 'customer_id')).toBe(false);
    const textual = { ...orders, columns: [field('customer_id', 'nvarchar')] };
    expect(findNameCandidates([customers, textual])).toHaveLength(0);
  });

  it('prefers a table-name match, then the more specific table, over a key-name-only match', () => {
    const users = object({ objectType: 'TABLE', objectName: 'base_users', columns: [field('id', 'bigint', true)] });
    const meta = object({ objectType: 'TABLE', objectName: 'base_inbox_meta', columns: [field('user_id', 'bigint', true)] });
    const feedback = object({ objectType: 'TABLE', objectName: 'base_app_feedback_messages', columns: [field('id', 'int', true)] });
    const dmMessages = object({ objectType: 'TABLE', objectName: 'base_direct_message_messages', columns: [field('id', 'int', true)] });
    const attachments = object({ objectType: 'TABLE', objectName: 'base_direct_message_attachments', columns: [field('id', 'int', true), field('message_id', 'int'), field('user_id', 'bigint')] });
    const keys = findNameCandidates([users, meta, feedback, dmMessages, attachments])
      .filter((edge) => edge.fromTable === 'base_direct_message_attachments')
      .map((edge) => `${edge.fromColumn}->${edge.toTable}`);
    expect(keys.sort()).toEqual(['message_id->base_direct_message_messages', 'user_id->base_users']);
    const keyOnly = findNameCandidates([meta, attachments]).find((edge) => edge.fromColumn === 'user_id');
    expect(keyOnly).toMatchObject({ toTable: 'base_inbox_meta', keyNameOnly: true });
  });

  it('reads definition joins and points them at the key side', () => {
    const candidates = findDefinitionCandidates([orders, warehouses, view]);
    expect(candidates).toEqual([expect.objectContaining({ fromTable: 'orders', fromColumn: 'warehouse_ref', toTable: 'warehouses', toColumn: 'id' })]);
    const merged = mergeCandidates([findNameCandidates([customers, orders]), findDefinitionCandidates([orders, warehouses, view])]);
    expect(merged).toHaveLength(2);
  });

  it('accepts on the probe, rejects below the ratio, and falls back to the method without a probe', () => {
    expect(decideRelation(new Set(['name']), 1, settings)).toEqual({ accepted: true, basis: 'value_inclusion_probe', inclusionRatio: 1 });
    expect(decideRelation(new Set(['name']), 0.5, settings).accepted).toBe(false);
    expect(decideRelation(new Set(['name']), null, settings)).toEqual({ accepted: true, basis: 'name_pattern_only', inclusionRatio: null });
    expect(decideRelation(new Set(['definition']), null, settings).basis).toBe('definition_join');
    expect(decideRelation(new Set(['name']), null, settings, true).accepted).toBe(false);
    expect(decideRelation(new Set(['name']), 1, settings, true).accepted).toBe(true);
  });

  it('probes candidates read-only and writes the accepted ones', async () => {
    const sync = vi.mocked(itemRepository.syncInferredRelations);
    sync.mockClear();
    const queries: string[] = [];
    const edgeDbQuery = vi.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes('[base_customers]')) return { data: [{ checked: 40, missing: 0 }], count: 1 };
      if (sql.includes('[products]')) return { data: [{ checked: 10, missing: 6 }], count: 1 };
      return { data: [{ checked: 5, missing: 0 }], count: 1 };
    }) as unknown as EdgeDbQueryFn;
    const probes = new DbEnrichmentProbeRunner(edgeDbQuery, { dataSourceId: 'ds' }, settings.probes);
    const result = await relateDataSource({
      dataSourceId: 'ds', sourceType: 'SQL Server', objects: [customers, products, orders, warehouses, view],
      mode: 'incremental', settings, runId: 7, probes, emit: async () => undefined,
    });
    expect(queries.every((sql) => sql.startsWith('SELECT COUNT(*) AS checked'))).toBe(true);
    expect(result.accepted).toBe(2);
    expect(result.rejected).toBe(1);
    expect(result.byTable.get('orders')?.map((edge) => edge.toTable).sort()).toEqual(['base_customers', 'warehouses']);
    const written = sync.mock.calls[0][0].relations;
    expect(written.map((entry) => entry.item.confidenceBasis).sort()).toEqual(['value_inclusion_probe', 'value_inclusion_probe']);
    const resources = new DbEnrichmentResourceTracker();
    probes.report(resources);
    expect(resources.get('probeQueries')).toEqual({ resource: 'probeQueries', state: 'used', count: 3 });
  });

  it('records a skipped probe line when probes are off', () => {
    const resources = new DbEnrichmentResourceTracker();
    new DbEnrichmentProbeRunner(vi.fn() as unknown as EdgeDbQueryFn, { dataSourceId: 'ds' }, { ...settings.probes, enabled: false }).report(resources);
    expect(resources.get('probeQueries')).toMatchObject({ state: 'skipped', reason: 'disabled_in_settings' });
  });
});

describe('#112 Phase 2 — ordering', () => {
  it('describes referenced tables first, then objects that use them, by importance', () => {
    const procedure = object({ objectType: 'PROCEDURE', objectName: 'usp_x', importance: 1, dependsOn: [{ objectType: 'VIEW', objectName: 'v_orders' }] });
    const inferred = new Map([['orders', [{ fromTable: 'orders', fromColumn: 'warehouse_ref', toTable: 'warehouses', toColumn: 'id' }]]]);
    const declaredOrders = { ...orders, relations: [{ fromTable: 'orders', fromColumn: 'customer_id', toTable: 'base_customers', toColumn: 'id' }] };
    const names = orderForDescribe([procedure, view, declaredOrders, customers, warehouses, products], inferred).map((entry) => entry.objectName);
    expect(names.indexOf('base_customers')).toBeLessThan(names.indexOf('orders'));
    expect(names.indexOf('warehouses')).toBeLessThan(names.indexOf('orders'));
    expect(names.indexOf('orders')).toBeLessThan(names.indexOf('v_orders'));
    expect(names.indexOf('v_orders')).toBeLessThan(names.indexOf('usp_x'));
    expect(names).toHaveLength(6);
  });

  it('breaks a cycle at its most important member', () => {
    const a = object({ objectType: 'TABLE', objectName: 'a', importance: 0.2, relations: [{ fromTable: 'a', fromColumn: 'b_id', toTable: 'b', toColumn: 'id' }] });
    const b = object({ objectType: 'TABLE', objectName: 'b', importance: 0.8, relations: [{ fromTable: 'b', fromColumn: 'a_id', toTable: 'a', toColumn: 'id' }] });
    expect(orderForDescribe([a, b]).map((entry) => entry.objectName)).toEqual(['b', 'a']);
  });
});

describe('#112 Phase 2 — describe from a definition', () => {
  const procedure = object({
    objectType: 'PROCEDURE',
    objectName: 'usp_close_order',
    parameters: [field('@order_id', 'int')],
    definition: 'CREATE PROCEDURE usp_close_order @order_id int AS UPDATE orders SET state = 2 WHERE id = @order_id; INSERT INTO audit_log(x) SELECT 1',
  });
  const objectsByName = new Map<string, HarvestedObject>([['orders', orders], ['usp_close_order', procedure]]);
  const item = (itemKind: DbEnrichmentItem['itemKind'], itemName: string): DbEnrichmentItem => ({
  id: 1,
    dataSourceId: 'ds', itemKind, objectType: 'PROCEDURE', objectName: 'usp_close_order', itemName, description: null, details: {}, evidence: [],
    confidence: null, confidenceBasis: null, status: 'pending', importance: 0.5, definitionHash: 'h', staleSince: null, lastRunId: null, updatedAt: null,
  });
  const makeContext = (answer: DefinitionAnswer | null): DefinitionDescribeContext => ({
    dataSourceId: 'ds', runId: 3, sourceType: 'SQL Server', ladder: [{ modelId: 'm' } as DefinitionDescribeContext['ladder'][number]], settings, mode: 'incremental',
    objectsByName, purposeByName: new Map([['orders', 'Customer orders.']]),
    probes: new DbEnrichmentProbeRunner(vi.fn() as unknown as EdgeDbQueryFn, { dataSourceId: 'ds' }, settings.probes),
    needsDescription: (entry) => entry.status === 'pending', emit: async () => undefined,
    ask: vi.fn().mockResolvedValue(answer),
  });

  beforeEach(() => {
    vi.mocked(itemRepository.updateItemMeaning).mockClear();
    vi.mocked(itemRepository.listItemsForObject).mockResolvedValue([item('OBJECT', ''), item('PARAMETER', '@order_id')]);
  });

  it('flags names that are not objects of the database', () => {
    expect(findUngroundedNames({ summary: 's', objectsMentioned: ['dbo.orders', '#tmp', 'ghost'], exampleCall: 'EXEC dbo.usp_close_order @order_id = 1' }, objectsByName)).toEqual(['ghost']);
  });

  it('writes a grounded description with computed reads and writes', async () => {
    const ctx = makeContext({
      summary: 'Closes an order.', output: 'Nothing; updates the order.', rules: ['Sets state to 2'], whenToUse: 'When an order ships.',
      exampleCall: 'EXEC usp_close_order @order_id = 10', parameters: [{ name: 'order_id', meaning: 'The order to close.' }], objectsMentioned: ['orders'],
    });
    const result = await describeFromDefinition(ctx, procedure);
    expect(result).toEqual({ described: true, grounded: true, itemsWritten: 2, columnsWritten: 0, summary: 'Closes an order.' });
    const [objectCall, parameterCall] = vi.mocked(itemRepository.updateItemMeaning).mock.calls.map(([input]) => input);
    expect(objectCall).toMatchObject({ itemKind: 'OBJECT', status: 'inferred', confidenceBasis: 'definition_read', confidence: settings.confidenceByBasis.definition_read });
    expect(objectCall.detailsPatch?.definitionInsight).toMatchObject({ reads: [], writes: ['orders'], grounded: true });
    expect(parameterCall).toMatchObject({ itemKind: 'PARAMETER', itemName: '@order_id', description: 'The order to close.' });
    const prompt = vi.mocked(ctx.ask!).mock.calls[0][1];
    expect(prompt).toContain('Writes: orders');
    expect(prompt).toContain('orders (TABLE): Customer orders.');
  });

  it('keeps an ungrounded description for review at a discounted confidence', async () => {
    const ctx = makeContext({ summary: 'Closes an order.', parameters: [{ name: '@ghost', meaning: 'x' }], objectsMentioned: ['order_archive'] });
    const result = await describeFromDefinition(ctx, procedure);
    expect(result.grounded).toBe(false);
    const [objectCall] = vi.mocked(itemRepository.updateItemMeaning).mock.calls.map(([input]) => input);
    expect(objectCall.status).toBe('needs-review');
    expect(objectCall.confidence).toBeCloseTo(settings.confidenceByBasis.definition_read * settings.describe.groundingFailureDiscount);
    expect(objectCall.detailsPatch?.definitionInsight).toMatchObject({ grounded: false, ungroundedNames: ['order_archive', '@ghost'] });
  });

  it('cuts a definition over the limit and says so', async () => {
    const long = { ...procedure, definition: `${procedure.definition} ${'-- pad\n'.repeat(400)}` };
    const ctx = makeContext({ summary: 'Closes an order.' });
    ctx.settings = { ...settings, describe: { ...settings.describe, maxDefinitionChars: 1000 } };
    await describeFromDefinition(ctx, long);
    expect(vi.mocked(ctx.ask!).mock.calls[0][1]).toContain('only the first 1000 characters');
    expect(vi.mocked(itemRepository.updateItemMeaning).mock.calls[0][0].detailsPatch?.definitionInsight).toMatchObject({ truncated: true });
  });
});
