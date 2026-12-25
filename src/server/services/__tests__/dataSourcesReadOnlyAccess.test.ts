import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../errors/HttpError';
import { DataSourcesService } from '../data-sources.service';
import {
  CREDENTIAL_KEY_VERSION_ENV,
  CREDENTIAL_MASTER_KEY_ENV,
  resetCredentialMasterKeyCacheForTests,
} from '../../domain/security/credentialVault/credentialCrypto';
import { configureCredentialVaultSequelizeForTests } from '../../domain/security/credentialVault/credentialVault';
import {
  ensureCredentialVaultTable,
  resetCredentialVaultModelCacheForTests,
} from '../../domain/security/credentialVault/credentialVaultSequelizeModel';
import { configureEdgeDataSourceSequelizeForTests } from '../../domain/data-sources/edgeDataSourceRepository';
import {
  ensureEdgeDataSourcesTable,
  resetEdgeDataSourceModelCacheForTests,
} from '../../domain/data-sources/edgeDataSourceSequelizeModel';
import {
  getDataSourcesFromSettings,
  resetEdgeDataSourcesCatalogForTests,
  saveDataSourcesToSettings,
} from '../../db/dataSourcesStore';
import type { ReadOnlyQueryRunner } from '../data-sources/readOnlyConnection';
import { parseReadOnlySql } from '../ai/mcp/builtin/readOnlySql';

const originalMaster = process.env[CREDENTIAL_MASTER_KEY_ENV];
const originalVersion = process.env[CREDENTIAL_KEY_VERSION_ENV];

let sequelize: Sequelize;
let tempDir: string;
let settingsPath: string;

beforeEach(async () => {
  process.env[CREDENTIAL_MASTER_KEY_ENV] = crypto.randomBytes(32).toString('hex');
  process.env[CREDENTIAL_KEY_VERSION_ENV] = '1';
  resetCredentialMasterKeyCacheForTests();
  resetCredentialVaultModelCacheForTests();
  resetEdgeDataSourceModelCacheForTests();
  resetEdgeDataSourcesCatalogForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureCredentialVaultSequelizeForTests(sequelize);
  configureEdgeDataSourceSequelizeForTests(sequelize);
  await ensureCredentialVaultTable(sequelize);
  await ensureEdgeDataSourcesTable(sequelize);

  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-ds-ro-'));
  settingsPath = path.join(tempDir, 'settings.json');
  fs.writeFileSync(settingsPath, '{}', 'utf8');
  saveDataSourcesToSettings(settingsPath, [{
    id: 'ds_default',
    name: 'default-db',
    type: 'SQL Server',
    host: 'localhost',
    port: 1433,
    database: 'AppEnd',
    username: 'sa_owner',
    password: 'default-secret',
    status: 'connected',
    isDefault: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '',
  }]);
});

afterEach(async () => {
  configureCredentialVaultSequelizeForTests(null);
  configureEdgeDataSourceSequelizeForTests(null);
  resetCredentialVaultModelCacheForTests();
  resetEdgeDataSourceModelCacheForTests();
  resetEdgeDataSourcesCatalogForTests();
  await sequelize.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalMaster === undefined) delete process.env[CREDENTIAL_MASTER_KEY_ENV];
  else process.env[CREDENTIAL_MASTER_KEY_ENV] = originalMaster;
  if (originalVersion === undefined) delete process.env[CREDENTIAL_KEY_VERSION_ENV];
  else process.env[CREDENTIAL_KEY_VERSION_ENV] = originalVersion;
  resetCredentialMasterKeyCacheForTests();
});

/** Fake SQL Server permission answers: `writable` decides what the login may do. */
const fakeSqlServer = (writable: boolean) => vi.fn(async (_connection, sql: string) => {
  if (/IS_SRVROLEMEMBER/.test(sql)) {
    return [{ is_sysadmin: 0, is_db_owner: writable ? 1 : 0, is_db_datawriter: 0, is_db_ddladmin: 0 }];
  }
  if (/fn_my_permissions/.test(sql)) return writable ? [{ permission_name: 'INSERT' }] : [];
  if (/HAS_PERMS_BY_NAME/.test(sql)) {
    return [{ can_select: 1, can_insert: writable ? 1 : 0, can_update: 0, can_delete: 0, can_alter: 0, can_execute: 0 }];
  }
  throw new Error(`unexpected SQL: ${sql}`);
}) as unknown as ReturnType<typeof vi.fn> & ReadOnlyQueryRunner;

const limits = () => ({ timeoutMs: 20_000, maxRows: 500 });

describe('DataSourcesService read-only login (#31 decision 15)', () => {
  it('stores the read-only login encrypted and never returns its password', async () => {
    const service = new DataSourcesService({ settingsPath });
    const saved = await service.saveReadOnlyAccess('ds_default', {
      username: 'assistant_ro',
      password: 'ro-secret-value',
      allowedSchemas: ['dbo', ' reporting ', 'DBO'],
    });
    expect(saved.body.readOnlyAccess).toEqual({
      configured: true,
      username: 'assistant_ro',
      allowedSchemas: ['dbo', 'reporting'],
      hasPassword: true,
    });

    const onDisk = fs.readFileSync(settingsPath, 'utf8');
    expect(onDisk).not.toContain('ro-secret-value');
    expect(onDisk).toContain('readOnlyAccessCipher');

    const listed = JSON.stringify(service.list().body);
    expect(listed).not.toContain('ro-secret-value');
    const item = service.list().body.items.find((entry) => entry.id === 'ds_default');
    expect(item?.readOnlyAccess).toEqual(saved.body.readOnlyAccess);

    const stored = getDataSourcesFromSettings(settingsPath).find((entry) => entry.id === 'ds_default');
    expect(stored?.readOnlyAccess?.password).toBe('ro-secret-value');

    // A later save of the data source keeps the read-only login; an empty password keeps the old one.
    await service.update('ds_default', { name: 'Control plane' });
    await service.saveReadOnlyAccess('ds_default', { username: 'assistant_ro', password: '', allowedSchemas: ['dbo'] });
    const kept = getDataSourcesFromSettings(settingsPath).find((entry) => entry.id === 'ds_default');
    expect(kept?.readOnlyAccess).toEqual({ username: 'assistant_ro', password: 'ro-secret-value', allowedSchemas: ['dbo'] });

    await service.removeReadOnlyAccess('ds_default');
    expect(getDataSourcesFromSettings(settingsPath)[0].readOnlyAccess).toBeUndefined();
  });

  it('stores an edge data source read-only login in the credential vault', async () => {
    const service = new DataSourcesService({ settingsPath });
    const created = await service.create({
      name: 'Reporting',
      type: 'PostgreSQL',
      host: 'localhost',
      port: 5432,
      database: 'reports',
      username: 'owner',
      password: 'edge-secret',
    });
    const id = String(created.body.id);
    await service.saveReadOnlyAccess(id, { username: 'reader_ro', password: 'edge-ro-secret', allowedSchemas: 'public, sales' });

    const edge = getDataSourcesFromSettings(settingsPath).find((entry) => entry.id === id);
    expect(edge?.readOnlyAccess).toEqual({ username: 'reader_ro', password: 'edge-ro-secret', allowedSchemas: ['public', 'sales'] });
    expect(JSON.stringify(service.list().body)).not.toContain('edge-ro-secret');
  });

  it('refuses the main login, a missing password and an empty schema list', async () => {
    const service = new DataSourcesService({ settingsPath });
    await expect(service.saveReadOnlyAccess('ds_default', { username: 'SA_OWNER', password: 'x', allowedSchemas: ['dbo'] }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.saveReadOnlyAccess('ds_default', { username: 'assistant_ro', allowedSchemas: ['dbo'] }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.saveReadOnlyAccess('ds_default', { username: 'assistant_ro', password: 'x', allowedSchemas: [] }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('Test reports a login that cannot write, running permission queries only', async () => {
    const run = fakeSqlServer(false);
    const service = new DataSourcesService({ settingsPath, readOnlyQuery: run, getQueryReadonlyLimits: limits });
    const result = await service.testReadOnlyAccess('ds_default', {
      username: 'assistant_ro',
      password: 'ro-secret-value',
      allowedSchemas: ['dbo'],
    });

    expect(result.body).toMatchObject({ status: 'connected', canWrite: false, readableSchemas: ['dbo'], writePermissions: [] });
    for (const call of run.mock.calls) {
      const [connection, sql] = call as [Record<string, unknown>, string];
      expect(connection).toMatchObject({ username: 'assistant_ro', sqlLoginOnly: true, requestTimeoutMs: 20_000 });
      // Each check is one read-only SELECT: the same parser query_readonly uses accepts it.
      expect(parseReadOnlySql(sql, 'SQL Server').ok).toBe(true);
    }
    // Nothing was saved by the test.
    expect(getDataSourcesFromSettings(settingsPath)[0].readOnlyAccess).toBeUndefined();
  });

  it('Test reports a login that can write', async () => {
    const service = new DataSourcesService({ settingsPath, readOnlyQuery: fakeSqlServer(true), getQueryReadonlyLimits: limits });
    const result = await service.testReadOnlyAccess('ds_default', {
      username: 'assistant_ro',
      password: 'ro-secret-value',
      allowedSchemas: ['dbo'],
    });
    expect(result.body.canWrite).toBe(true);
    expect(result.body.writePermissions).toEqual(expect.arrayContaining(['db_owner', 'INSERT on the database', 'INSERT on schema dbo']));
    expect(result.body.message).toContain('can write');
  });

  it('Test uses the stored login when the form leaves fields empty, and reports a failed connection', async () => {
    const run = vi.fn(async () => {
      throw new Error("Login failed for user 'assistant_ro'.");
    }) as unknown as ReturnType<typeof vi.fn> & ReadOnlyQueryRunner;
    const service = new DataSourcesService({ settingsPath, readOnlyQuery: run, getQueryReadonlyLimits: limits });
    await service.saveReadOnlyAccess('ds_default', { username: 'assistant_ro', password: 'stored-ro', allowedSchemas: ['dbo'] });

    const result = await service.testReadOnlyAccess('ds_default', { password: '' });
    expect(result.body).toMatchObject({ status: 'error', canWrite: null });
    expect(result.body.message).toContain('Login failed');
    expect(result.body.message).not.toContain('stored-ro');
    const [connection] = run.mock.calls[0] as [Record<string, unknown>];
    expect(connection).toMatchObject({ username: 'assistant_ro', password: 'stored-ro' });
  });
});

describe('DataSourcesService SQL Console query (#327 Q6)', () => {
  const setup = async (allowedSchemas: string[]) => {
    await new DataSourcesService({ settingsPath }).saveReadOnlyAccess('ds_default', {
      username: 'assistant_ro',
      password: 'ro-secret-value',
      allowedSchemas,
    });
    const readOnlyQuery = vi.fn(async () => [{ a: 1 }]) as unknown as ReturnType<typeof vi.fn> & ReadOnlyQueryRunner;
    const edgeDbQuery = vi.fn(async () => ({ data: [{ a: 2 }], count: 1, source: { id: 'ds_default', name: 'default-db', type: 'SQL Server' } }));
    const service = new DataSourcesService({
      settingsPath,
      readOnlyQuery,
      edgeDbQuery: edgeDbQuery as never,
      getQueryReadonlyLimits: limits,
    });
    const run = (sql: string, allowWrite?: boolean) => service.executeDataSourceQuery({ dataSourceId: 'ds_default', sql, allowWrite });
    return { readOnlyQuery, edgeDbQuery, run };
  };

  it('reads with the read-only login when it may read the schemas', async () => {
    const { readOnlyQuery, edgeDbQuery, run } = await setup(['dbo']);
    const result = await run('SELECT a FROM demo');
    expect(result.body).toMatchObject({ data: [{ a: 1 }], source: { id: 'ds_default' } });
    expect(readOnlyQuery.mock.calls[0][0]).toMatchObject({ username: 'assistant_ro', sqlLoginOnly: true });
    expect(edgeDbQuery).not.toHaveBeenCalled();
  });

  it('keeps the main login for other schemas, plans and write mode', async () => {
    const { readOnlyQuery, edgeDbQuery, run } = await setup(['reporting']);
    await run('SELECT a FROM demo');
    await run('SELECT a FROM dbo.demo');
    await run('EXPLAIN SELECT a FROM reporting.demo');
    await run('EXEC sync_rows', true);
    expect(edgeDbQuery).toHaveBeenCalledTimes(4);
    expect(readOnlyQuery).not.toHaveBeenCalled();
  });

  it('refuses a procedure and a hidden second statement without write mode', async () => {
    const { readOnlyQuery, edgeDbQuery, run } = await setup(['dbo']);
    await expect(run('EXEC sync_rows')).rejects.toMatchObject({ statusCode: 400 });
    await expect(run("SELECT '--' AS a; DELETE FROM demo")).rejects.toMatchObject({ statusCode: 400 });
    expect(edgeDbQuery).not.toHaveBeenCalled();
    expect(readOnlyQuery).not.toHaveBeenCalled();
  });
});
