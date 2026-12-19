import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPhase1ToolRegistry } from '../../../../../../core/ai/tools/ToolRegistry';
import { getAiCapabilityPack } from '../../../../../../shared/api/contracts/ai/capabilityPacks';
import { resetEdgeDataSourcesCatalogForTests, saveDataSourcesToSettings, seedEdgeDataSourcesCatalogForTests, toApiDataSource } from '../../../../../db/dataSourcesStore';
import type { EdgeDbQueryFn } from '../../../../server-function.service';
import type { EdgeModelDefinition } from '../../../../../../shared/api/contracts/data-api';
import type { ReadOnlyQueryRunner } from '../../../../data-sources/readOnlyConnection';
import { buildSqlServerConfig } from '../../../../../../core/database/EdgeDbRouter';
import { registerBuiltinCapabilityPacks } from '../index';
import {
  DESCRIBE_SCHEMA_TOOL_NAME,
  executeDescribeSchema,
  executeListDataSources,
  executeQueryReadonly,
  LIST_DATA_SOURCES_TOOL_NAME,
  QUERY_READONLY_TOOL_NAME,
  sanitizeDataSourceForAgent,
  validateReadOnlySql,
  type DataToolsDeps,
} from '../dataTools';

describe('appendo-data pack', () => {
  let tempDir: string;
  let settingsPath: string;
  let edgeDbQuery: EdgeDbQueryFn;
  let deps: DataToolsDeps;
  let readOnlyQuery: ReturnType<typeof vi.fn> & ReadOnlyQueryRunner;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-data-pack-'));
    settingsPath = path.join(tempDir, 'settings.json');
    fs.writeFileSync(settingsPath, '{}', 'utf8');

    saveDataSourcesToSettings(settingsPath, [{
      id: 'ds_test',
      name: 'Test PostgreSQL',
      type: 'PostgreSQL',
      host: 'localhost',
      port: 5432,
      database: 'AppEnd',
      username: 'postgres',
      password: 'secret-password',
      encrypt: false,
      trustServerCertificate: true,
      pooling: false,
      status: 'connected',
      isDefault: true,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }]);

    edgeDbQuery = vi.fn(async () => ({
      data: [{ id: 1, name: 'alpha' }],
      count: 1,
      source: { id: 'ds_test', name: 'Test PostgreSQL', type: 'PostgreSQL' },
    }));

    readOnlyQuery = vi.fn(async () => [{ id: 1, name: 'alpha' }]) as ReturnType<typeof vi.fn> & ReadOnlyQueryRunner;

    deps = {
      getSettingsPath: () => settingsPath,
      listModels: () => [],
      edgeDbQuery,
      readOnlyQuery,
      getQueryReadonlyLimits: () => ({ timeoutMs: 15_000, maxRows: 3 }),
    };
  });

  const seedSqlServerSource = (readOnly: boolean) => {
    seedEdgeDataSourcesCatalogForTests([{
      id: 'ds_mssql',
      name: 'Reporting',
      type: 'SQL Server',
      host: 'db.example.test',
      port: 1433,
      database: 'Reporting',
      username: 'app_owner',
      password: 'main-secret',
      readOnlyAccess: readOnly
        ? { username: 'assistant_ro', password: 'ro-secret', allowedSchemas: ['dbo', 'sales'] }
        : undefined,
      encrypt: true,
      trustServerCertificate: true,
      pooling: true,
      status: 'connected',
      isDefault: false,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }]);
  };

  afterEach(() => {
    resetEdgeDataSourcesCatalogForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('registers data pack tools when appendo-data is enabled', () => {
    const registry = createPhase1ToolRegistry('agent', ['data']);
    registerBuiltinCapabilityPacks(registry, ['appendo-data']);

    const names = registry.listDefinitions().map((tool) => tool.name);
    getAiCapabilityPack('appendo-data').toolNames.forEach((name) => {
      expect(names).toContain(name);
    });
  });

  it('blocks data tools in plan mode', () => {
    const registry = createPhase1ToolRegistry('plan', ['data']);
    registerBuiltinCapabilityPacks(registry, ['appendo-data']);

    const names = registry.listDefinitions().map((tool) => tool.name);
    expect(names).not.toContain(LIST_DATA_SOURCES_TOOL_NAME);
    expect(names).not.toContain(DESCRIBE_SCHEMA_TOOL_NAME);
    expect(names).not.toContain(QUERY_READONLY_TOOL_NAME);
  });

  it('list_data_sources redacts passwords', () => {
    const result = executeListDataSources(deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // The store also lists the default data source under its alias ids (ds_default_local, …).
    const saved = result.data.items.find((item) => item.id === 'ds_test');
    expect(saved?.name).toBe('Test PostgreSQL');
    expect(saved?.hasPassword).toBe(true);
    result.data.items.forEach((item) => expect(item.password).toBeUndefined());
  });

  it('sanitizeDataSourceForAgent never exposes raw password', () => {
    const sanitized = sanitizeDataSourceForAgent(toApiDataSource({
      id: 'ds_x',
      name: 'X',
      type: 'PostgreSQL',
      host: 'localhost',
      port: 5432,
      database: 'db',
      username: 'user',
      password: 'raw-secret',
      encrypt: true,
      trustServerCertificate: true,
      pooling: false,
      status: 'connected',
      isDefault: false,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }));

    expect(sanitized.password).toBeUndefined();
    expect(sanitized.hasPassword).toBe(true);
  });

  it('validateReadOnlySql rejects mutating statements', () => {
    expect(validateReadOnlySql('INSERT INTO users VALUES (1)').ok).toBe(false);
    expect(validateReadOnlySql('DELETE FROM users').ok).toBe(false);
    expect(validateReadOnlySql('SELECT 1; DROP TABLE users').ok).toBe(false);
  });

  it('validateReadOnlySql allows SELECT and WITH', () => {
    expect(validateReadOnlySql('SELECT id FROM users WHERE id = ?').ok).toBe(true);
    expect(validateReadOnlySql('WITH cte AS (SELECT 1 AS n) SELECT n FROM cte').ok).toBe(true);
  });

  it('describe_schema returns catalog when objectName is omitted', async () => {
    edgeDbQuery = vi.fn(async () => ({
      data: [{ name: 'users' }, { name: 'orders' }],
      count: 2,
    }));
    deps.edgeDbQuery = edgeDbQuery;

    const result = await executeDescribeSchema({ dataSourceId: 'ds_test' }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok || !('catalog' in result.data)) throw new Error('expected a catalog');

    expect(result.data.catalog.TABLE).toEqual(['orders', 'users']);
    expect(edgeDbQuery).toHaveBeenCalled();
  });

  const semanticModel = (id: string, objectName: string, semantic: EdgeModelDefinition['semantic']): EdgeModelDefinition => ({
    id,
    dataSourceId: 'ds_test',
    schema: null,
    objectName,
    objectType: 'TABLE',
    sequelize: { modelName: objectName, tableName: objectName },
    columns: [
      { name: 'id', field: 'id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
      { name: 'customer_id', field: 'customer_id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: true, isPrimaryKey: false, isForeignKey: false },
      { name: 'status', field: 'status', dataType: 'char', sequelizeType: 'STRING', allowNull: true, isPrimaryKey: false, isForeignKey: false },
    ],
    primaryKey: 'id',
    associations: [],
    schemaFingerprint: 'fp',
    readOnly: false,
    labels: { title: objectName },
    status: 'ready',
    ...(semantic ? { semantic } : {}),
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  });

  it('describe_schema adds the meanings and synonyms of modeled tables to the catalog (decision 16)', async () => {
    // Same names as the catalog test above: the schema catalog is cached per data source.
    deps.edgeDbQuery = vi.fn(async () => ({ data: [{ name: 'users' }, { name: 'orders' }], count: 2 }));
    deps.listModels = () => [
      semanticModel('em_inv', 'orders', { description: 'One sales order.', synonyms: { fa: ['فاکتور'] } }),
      semanticModel('em_usr', 'users', undefined),
      semanticModel('em_gone', 'not_in_catalog', { description: 'Dropped table.' }),
    ];

    const result = await executeDescribeSchema({ dataSourceId: 'ds_test', objectType: 'TABLE' }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok || !('catalog' in result.data)) throw new Error('expected a catalog');
    expect(result.data.meanings).toEqual({ orders: { description: 'One sales order.', synonyms: { fa: ['فاکتور'] } } });
  });

  it('describe_schema adds the semantic layer of a modeled table in compact form (decision 16)', async () => {
    deps.edgeDbQuery = vi.fn(async () => ({ data: [], count: 0 }));
    deps.listModels = () => [
      semanticModel('em_cust', 'customers_sem', undefined),
      semanticModel('em_ord', 'orders_sem', {
        description: 'One customer order.',
        synonyms: { fa: ['سفارش'], en: ['purchase'] },
        columns: {
          status: { description: 'Where the order is.', enumSamples: ['A = active', 'C = cancelled'], synonyms: { fa: ['وضعیت'] } },
          customer_id: { description: 'Who ordered.', personal: true },
        },
        relationships: [{ column: 'customer_id', references: { model: 'em_cust', column: 'id' }, description: 'The buyer.' }],
      }),
    ];

    const result = await executeDescribeSchema({ dataSourceId: 'ds_test', objectType: 'TABLE', objectName: 'orders_sem' }, deps);
    expect(result.ok).toBe(true);
    if (!result.ok || !('fields' in result.data)) throw new Error('expected fields');
    expect(result.data.edgeModelId).toBe('em_ord');
    expect(result.data.semantic).toEqual({
      description: 'One customer order.',
      synonyms: { fa: ['سفارش'], en: ['purchase'] },
      columns: [
        { name: 'status', description: 'Where the order is.', synonyms: { fa: ['وضعیت'] }, enumSamples: ['A = active', 'C = cancelled'] },
        { name: 'customer_id', description: 'Who ordered.', personal: true },
      ],
      relationships: [{ column: 'customer_id', references: 'customers_sem.id', description: 'The buyer.' }],
    });
  });

  it('query_readonly refuses a data source without a read-only login and never uses the main login', async () => {
    seedSqlServerSource(false);
    const result = await executeQueryReadonly({ dataSourceId: 'ds_mssql', sql: 'SELECT id FROM dbo.users' }, deps);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('read_only_login_missing');
    expect(result.summary).toContain('Read-only access for the assistant');
    expect(readOnlyQuery).not.toHaveBeenCalled();
    expect(edgeDbQuery).not.toHaveBeenCalled();
  });

  it('query_readonly runs on the read-only login with the row limit in the SQL and the timeout on the connection', async () => {
    seedSqlServerSource(true);
    const result = await executeQueryReadonly(
      { dataSourceId: 'ds_mssql', sql: 'SELECT id, name FROM dbo.users ORDER BY name', params: '[]' },
      deps,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // #31 decision 17 — the rows go to the chat as a table; the model gets a summary.
    expect(result.uiAttachment).toEqual({ kind: 'table', columns: ['id', 'name'], rows: [{ id: 1, name: 'alpha' }], rowCount: 1, truncated: false });
    expect('rows' in result.data).toBe(false);
    expect('rowsSummary' in result.data && result.data.rowsSummary).toMatchObject({
      rowCount: 1,
      columns: ['id', 'name'],
      previewRows: [{ id: 1, name: 'alpha' }],
      numericColumns: { id: { min: 1, max: 1, sum: 1 } },
      rowsShownToUser: true,
    });
    expect(result.data.truncated).toBe(false);
    expect(edgeDbQuery).not.toHaveBeenCalled();
    expect(readOnlyQuery).toHaveBeenCalledTimes(1);

    const [connection, sql, params] = readOnlyQuery.mock.calls[0];
    expect(connection).toMatchObject({
      username: 'assistant_ro',
      password: 'ro-secret',
      requestTimeoutMs: 15_000,
      sqlLoginOnly: true,
      host: 'db.example.test',
      database: 'Reporting',
    });
    expect(connection.id).not.toBe('ds_mssql');
    expect(sql).toBe('SELECT TOP (4) id, name FROM dbo.users ORDER BY name');
    expect(params).toEqual([]);

    // The timeout reaches the SQL Server driver config, and Windows integrated auth is never used.
    const driverConfig = buildSqlServerConfig(connection, 2);
    expect(driverConfig.requestTimeout).toBe(15_000);
    expect(driverConfig.options?.requestTimeout).toBe(15_000);
    expect(driverConfig.user).toBe('assistant_ro');
    expect(driverConfig.options?.trustedConnection).toBeUndefined();
  });

  it('query_readonly reports truncated when the database returned the extra row', async () => {
    seedSqlServerSource(true);
    readOnlyQuery.mockResolvedValueOnce([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    const result = await executeQueryReadonly({ dataSourceId: 'ds_mssql', sql: 'SELECT id FROM dbo.users' }, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.truncated).toBe(true);
    expect(result.uiAttachment?.rows).toHaveLength(3);
    expect(result.uiAttachment?.truncated).toBe(true);
    expect(result.data.maxRows).toBe(3);
  });

  it('query_readonly gives the model the rows only with includeRowsForModel (the table still goes to the chat)', async () => {
    seedSqlServerSource(true);
    readOnlyQuery.mockResolvedValueOnce([{ id: 1, total: 5 }, { id: 2, total: 7 }]);
    const result = await executeQueryReadonly(
      { dataSourceId: 'ds_mssql', sql: 'SELECT id, total FROM dbo.orders', includeRowsForModel: true },
      deps,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect('rows' in result.data && result.data.rows).toEqual([{ id: 1, total: 5 }, { id: 2, total: 7 }]);
    expect('rowsSummary' in result.data).toBe(false);
    expect(result.uiAttachment?.rowCount).toBe(2);
  });

  it('query_readonly refuses a schema outside the allowed list before running', async () => {
    seedSqlServerSource(true);
    const result = await executeQueryReadonly({ dataSourceId: 'ds_mssql', sql: 'SELECT * FROM hr.salaries' }, deps);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('schema_not_allowed');
    expect(readOnlyQuery).not.toHaveBeenCalled();
  });

  it('query_readonly refuses multiple statements', async () => {
    seedSqlServerSource(true);
    const result = await executeQueryReadonly({ dataSourceId: 'ds_mssql', sql: 'SELECT 1; SELECT 2' }, deps);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('invalid_sql');
    expect(readOnlyQuery).not.toHaveBeenCalled();
  });

  it('list_data_sources says whether a read-only login is set, never its password', () => {
    seedSqlServerSource(true);
    const result = executeListDataSources(deps);
    const item = result.data.items.find((entry) => entry.id === 'ds_mssql');
    expect(item?.readOnlyAccessConfigured).toBe(true);
    expect(item?.allowedSchemas).toEqual(['dbo', 'sales']);
    expect(JSON.stringify(result)).not.toContain('ro-secret');
  });

  it('query_readonly rejects non-SQL data source types', async () => {
    seedEdgeDataSourcesCatalogForTests([{
      id: 'ds_unsupported',
      name: 'Unsupported Engine',
      type: 'UnsupportedEngine',
      host: 'localhost',
      port: 1,
      database: '',
      username: '',
      password: '',
      encrypt: true,
      trustServerCertificate: true,
      pooling: false,
      status: 'connected',
      isDefault: false,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }]);

    const result = await executeQueryReadonly(
      { dataSourceId: 'ds_unsupported', sql: 'SELECT 1' },
      deps,
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('unsupported_data_source_type');
  });
});
