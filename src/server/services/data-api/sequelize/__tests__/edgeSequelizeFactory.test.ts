import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import type { SchemaFieldInfo } from '../../../../utils/dataSourceSchemaIntrospection';
import {
  buildDynamicModelAttributes,
  buildModelDefinitionDraft,
  defineDynamicModel,
  resolvePrimaryKeyFromFields,
} from '../buildDynamicModel';
import { buildSequelizeOptions } from '../dialectConfig';
import { EdgeSequelizeFactory, resetEdgeSequelizeFactoryCache } from '../edgeSequelizeFactory';
import type { StoredDataSource } from '../../../../db/dataSourcesStore';

const sampleFields: SchemaFieldInfo[] = [
  {
    name: 'id',
    dataType: 'INTEGER',
    suggestedFieldType: 'integer',
    nullable: false,
    isPrimaryKey: true,
  },
  {
    name: 'name',
    dataType: 'TEXT',
    suggestedFieldType: 'string',
    nullable: false,
    isPrimaryKey: false,
  },
];

describe('buildDynamicModel', () => {
  it('maps introspection fields to edge model columns and primary key', () => {
    const draft = buildModelDefinitionDraft({
      dataSourceId: 'ds_sqlite',
      objectName: 'widgets',
      fields: sampleFields,
    });

    expect(draft.columns).toHaveLength(2);
    expect(draft.primaryKey).toBe('id');
    expect(draft.sequelize.modelName).toBe('Widgets');
    expect(resolvePrimaryKeyFromFields(sampleFields)).toBe('id');
  });

  it('builds Sequelize attributes for dynamic define', () => {
    const draft = buildModelDefinitionDraft({
      dataSourceId: 'ds_sqlite',
      objectName: 'widgets',
      fields: sampleFields,
    });
    const attributes = buildDynamicModelAttributes(draft.columns, draft.primaryKey);
    expect(attributes.id).toBeTruthy();
    expect(attributes.name).toBeTruthy();
  });
});

describe('EdgeSequelizeFactory sqlite smoke', () => {
  let tmpDir = '';
  let dbPath = '';

  afterEach(async () => {
    await resetEdgeSequelizeFactoryCache();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('defines a model and runs findAll with limit', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sea0-sqlite-'));
    dbPath = path.join(tmpDir, 'widgets.sqlite');

    const sqlite = new Database(dbPath);
    sqlite.exec(`
      CREATE TABLE widgets (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL
      );
      INSERT INTO widgets (id, name) VALUES (1, 'Alpha'), (2, 'Beta');
    `);
    sqlite.close();

    const source: StoredDataSource = {
      id: 'ds_sqlite_local',
      name: 'SQLite Local',
      type: 'SQLite',
      host: 'localhost',
      port: 0,
      database: dbPath,
      status: 'connected',
      isDefault: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const options = buildSequelizeOptions(source);
    expect(options.dialect).toBe('sqlite');

    const factory = new EdgeSequelizeFactory({
      getDataSources: () => [source],
    });

    const sequelize = await factory.getOrCreate(source.id);
    const draft = buildModelDefinitionDraft({
      dataSourceId: source.id,
      objectName: 'widgets',
      fields: sampleFields,
    });

    const Model = defineDynamicModel(sequelize, {
      sequelize: draft.sequelize,
      columns: draft.columns,
      primaryKey: draft.primaryKey,
      objectType: 'TABLE',
    });

    const rows = await Model.findAll({ limit: 10 });
    expect(rows).toHaveLength(2);
    expect(rows[0].get('name')).toBe('Alpha');
  });

  it('creates independent Sequelize pool config from StoredDataSource credentials', () => {
    const source: StoredDataSource = {
      id: 'ds_pg',
      name: 'Postgres',
      type: 'PostgreSQL',
      host: 'localhost',
      port: 5432,
      database: 'append',
      username: 'postgres',
      password: 'secret',
      status: 'connected',
      isDefault: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const options = buildSequelizeOptions(source);
    expect(options.dialect).toBe('postgres');
    expect((options.pool as { max?: number })?.max).toBe(25);
    expect((options.pool as { min?: number; acquire?: number; evict?: number })?.min).toBe(0);
    expect((options.pool as { acquire?: number })?.acquire).toBe(20_000);
    expect((options.pool as { evict?: number })?.evict).toBe(5_000);
    expect(options.retry?.max).toBe(2);
  });

  it('sets edge SQL Server timeouts and deduplicates a cold open', async () => {
    const source: StoredDataSource = {
      id: 'ds_mssql_edge',
      name: 'SQL',
      type: 'SQL Server',
      host: 'localhost',
      port: 1433,
      database: 'append',
      username: 'sa',
      password: 'secret',
      status: 'connected',
      isDefault: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const options = buildSequelizeOptions(source);
    const dialectOptions = options.dialectOptions as { options?: { requestTimeout?: number; connectTimeout?: number } };
    expect(dialectOptions.options?.requestTimeout).toBe(20_000);
    expect(dialectOptions.options?.connectTimeout).toBe(60_000);
    expect(options.retry?.max).toBe(2);

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sea0-dedupe-'));
    dbPath = path.join(tmpDir, 'widgets.sqlite');
    const sqlite = new Database(dbPath);
    sqlite.exec('CREATE TABLE widgets (id INTEGER PRIMARY KEY, name TEXT NOT NULL);');
    sqlite.close();
    const sqliteSource: StoredDataSource = {
      id: 'ds_sqlite_dedupe',
      name: 'SQLite',
      type: 'SQLite',
      host: 'localhost',
      port: 0,
      database: dbPath,
      status: 'connected',
      isDefault: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const factory = new EdgeSequelizeFactory({ getDataSources: () => [sqliteSource] });
    let calls = 0;
    const authenticate = vi.spyOn(Sequelize.prototype, 'authenticate').mockImplementation(async () => {
      calls += 1;
      await new Promise((resolve) => { setTimeout(resolve, 30); });
    });
    try {
      const [left, right] = await Promise.all([
        factory.getOrCreate(sqliteSource.id),
        factory.getOrCreate(sqliteSource.id),
      ]);
      expect(left).toBe(right);
      expect(calls).toBe(1);
    } finally {
      authenticate.mockRestore();
    }
  });

  it('does not cache a failed cold open', async () => {
    const source: StoredDataSource = {
      id: 'ds_sqlite_fail',
      name: 'SQLite',
      type: 'SQLite',
      host: 'localhost',
      port: 0,
      database: ':memory:',
      status: 'connected',
      isDefault: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const factory = new EdgeSequelizeFactory({ getDataSources: () => [source] });
    const authenticate = vi.spyOn(Sequelize.prototype, 'authenticate')
      .mockRejectedValueOnce(Object.assign(new Error('socket down'), { code: 'ESOCKET' }));
    await expect(factory.getOrCreate(source.id)).rejects.toThrow('socket down');
    authenticate.mockImplementation(async () => undefined);
    const opened = await factory.getOrCreate(source.id);
    expect(opened).toBeTruthy();
    expect(await factory.getOrCreate(source.id)).toBe(opened);
    authenticate.mockRestore();
  });
});
