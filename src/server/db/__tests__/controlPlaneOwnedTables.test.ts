import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QueryTypes, type Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createControlPlaneSequelize } from '../controlPlaneSequelize';
import { ensureControlPlaneOwnedTables } from '../controlPlaneOwnedTables';
import { CONTROL_PLANE_TABLE_CONSTRAINTS } from '../controlPlaneTableConstraints';
import { CONTROL_PLANE_TABLE_MODELS } from '../controlPlaneTableModels';

const tableName = (sequelize: Sequelize, getModel: (typeof CONTROL_PLANE_TABLE_MODELS)[number]): string => {
  const name = getModel(sequelize).getTableName();
  return typeof name === 'string' ? name : name.tableName;
};

describe('controlPlaneTableConstraints', () => {
  const sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: 'file::memory:' });

  afterAll(async () => {
    await sequelize.close();
  });

  it('lists constraints for every owned table, on columns the models have', () => {
    for (const getModel of CONTROL_PLANE_TABLE_MODELS) {
      const model = getModel(sequelize);
      const table = tableName(sequelize, getModel);
      const constraints = CONTROL_PLANE_TABLE_CONSTRAINTS[table];
      expect(constraints, table).toBeDefined();
      const columns = new Set(Object.entries(model.getAttributes()).map(([key, attribute]) => attribute.field ?? key));
      for (const index of constraints!.indexes) {
        for (const column of index.columns) expect(columns.has(column.split(' ')[0]!), `${table}.${index.name}`).toBe(true);
      }
      for (const foreignKey of constraints!.foreignKeys) {
        for (const column of foreignKey.columns) expect(columns.has(column), `${table}.${foreignKey.name}`).toBe(true);
        expect(CONTROL_PLANE_TABLE_CONSTRAINTS[foreignKey.table], foreignKey.name).toBeDefined();
      }
    }
  });
});

describe('unique indexes on SQL Server', () => {
  // It counts NULLs as equal, so a unique index over a nullable column needs a filter, or one row may lack the value.
  const ALWAYS_FILLED = new Set(['uq_api_connections_family_grantee_env']);

  it('leave rows without a value out', () => {
    const snapshot = JSON.parse(fs.readFileSync('changes/baseline/0000_baseline.snapshot.json', 'utf8')) as {
      tables: Array<{ columns: Array<{ name: string; nullable: boolean }>; indexes: Array<{ name: string; unique: boolean; keys: string[]; filter: string | null }> }>;
    };
    const wrong = snapshot.tables.flatMap(({ columns, indexes }) => {
      const nullable = new Set(columns.filter((column) => column.nullable).map((column) => column.name));
      return indexes
        .filter((index) => index.unique && !index.filter && index.keys.some((key) => nullable.has(key.split(' ')[0]!)))
        .map((index) => index.name);
    });
    expect(wrong.filter((name) => !ALWAYS_FILLED.has(name))).toEqual([]);
  });
});

describe('ensureControlPlaneOwnedTables (SQLite)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-owned-tables-'));
  const sequelize = createControlPlaneSequelize({
    provider: 'sqlite',
    url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}`,
  });
  let created: string[] = [];

  beforeAll(async () => {
    created = await ensureControlPlaneOwnedTables(sequelize);
  }, 120_000);

  afterAll(async () => {
    await sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('creates every owned table once', async () => {
    expect(created).toHaveLength(CONTROL_PLANE_TABLE_MODELS.length);
    expect(await ensureControlPlaneOwnedTables(sequelize)).toEqual([]);
  });

  it('creates the listed indexes and foreign keys', async () => {
    for (const table of created) {
      const indexes = await sequelize.query<{ name: string; unique: number }>(`PRAGMA index_list('${table}')`, { type: QueryTypes.SELECT });
      const foreignKeys = await sequelize.query<{ table: string; from: string; to: string; on_delete: string }>(
        `PRAGMA foreign_key_list('${table}')`,
        { type: QueryTypes.SELECT },
      );
      const constraints = CONTROL_PLANE_TABLE_CONSTRAINTS[table]!;
      for (const index of constraints.indexes) {
        const found = indexes.find((row) => row.name === index.name);
        expect(found, `${table}.${index.name}`).toBeDefined();
        expect(Boolean(found!.unique), `${table}.${index.name}`).toBe(index.unique);
      }
      for (const foreignKey of constraints.foreignKeys) {
        const found = foreignKeys.find((row) => row.from === foreignKey.columns[0] && row.table === foreignKey.table);
        expect(found, `${table}.${foreignKey.name}`).toBeDefined();
        expect(found!.to).toBe(foreignKey.referencedColumns[0]);
        expect(found!.on_delete).toBe(foreignKey.onDelete);
      }
    }
  });

  it('gives timestamp columns a database default', async () => {
    await sequelize.query("INSERT INTO base_roles (name) VALUES ('PROBE')");
    const rows = await sequelize.query<{ created_at: string | null }>("SELECT created_at FROM base_roles WHERE name = 'PROBE'", {
      type: QueryTypes.SELECT,
    });
    expect(rows[0]?.created_at).toBeTruthy();
  });
});
