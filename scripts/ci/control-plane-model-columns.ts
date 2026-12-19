/**
 * Columns of the control-plane Sequelize models (CONTROL_PLANE_TABLE_MODELS), one line per column:
 * `table.column NULL|NOT NULL`.
 *
 *   npx tsx scripts/ci/control-plane-model-columns.ts           compare with control-plane-model-columns.txt
 *   npx tsx scripts/ci/control-plane-model-columns.ts --write   rewrite that file (same commit as the model change)
 *
 * With MSSQL_SA_PASSWORD and MSSQL_DATABASE set it compares the models with INFORMATION_SCHEMA of that database
 * instead: every model column must exist there with the same nullability. The password is never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';
import { CONTROL_PLANE_TABLE_MODELS } from '../../src/server/db/controlPlaneTableModels';
import { ciSqlServerConnection } from './mssqlCiServer.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MODEL_COLUMNS_SNAPSHOT = 'scripts/ci/control-plane-model-columns.txt';

export type ModelColumn = { table: string; column: string; nullable: boolean };

export const listModelColumns = async (): Promise<ModelColumn[]> => {
  const sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: 'file::memory:' });
  try {
    const columns: ModelColumn[] = [];
    for (const getModel of CONTROL_PLANE_TABLE_MODELS) {
      const model = getModel(sequelize);
      const name = model.getTableName();
      const table = typeof name === 'string' ? name : name.tableName;
      for (const [key, attribute] of Object.entries(model.getAttributes())) {
        columns.push({ table, column: attribute.field ?? key, nullable: attribute.allowNull !== false && !attribute.primaryKey });
      }
    }
    return columns.sort((a, b) => `${a.table}.${a.column}`.localeCompare(`${b.table}.${b.column}`));
  } finally {
    await sequelize.close();
  }
};

export const formatModelColumns = (columns: ModelColumn[]): string =>
  columns.map((entry) => `${entry.table}.${entry.column} ${entry.nullable ? 'NULL' : 'NOT NULL'}`).join('\n') + '\n';

const compareSnapshot = async (write: boolean): Promise<number> => {
  const file = path.join(REPO_ROOT, MODEL_COLUMNS_SNAPSHOT);
  const actual = formatModelColumns(await listModelColumns());
  if (write) {
    fs.writeFileSync(file, actual);
    console.log(`Wrote ${MODEL_COLUMNS_SNAPSHOT}.`);
    return 0;
  }
  const expected = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (actual !== expected) {
    console.error(`The control-plane models do not match ${MODEL_COLUMNS_SNAPSHOT}.`);
    console.error('Regenerate it in the same commit as the model change: npx tsx scripts/ci/control-plane-model-columns.ts --write');
    return 1;
  }
  console.log(`Control-plane model columns match the snapshot (${actual.split('\n').length - 1}).`);
  return 0;
};

/** Every model column must exist in the database with the same nullability. Returns the differences. */
export const compareModelColumnsWithDatabase = async (options: { password: string; database: string }): Promise<string[]> => {
  const sql = (await import('mssql')).default;
  const pool = await new sql.ConnectionPool({
    ...ciSqlServerConnection(),
    user: 'sa',
    password: options.password,
    database: options.database,
  }).connect();
  try {
    const rows = await pool.request().query<{ TABLE_NAME: string; COLUMN_NAME: string; IS_NULLABLE: string }>(
      "SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'dbo'",
    );
    const have = new Map<string, boolean>();
    for (const row of rows.recordset) have.set(`${row.TABLE_NAME}.${row.COLUMN_NAME}`.toLowerCase(), row.IS_NULLABLE === 'YES');
    const differences: string[] = [];
    for (const entry of await listModelColumns()) {
      const nullable = have.get(`${entry.table}.${entry.column}`.toLowerCase());
      if (nullable === undefined) differences.push(`${entry.table}.${entry.column} is missing`);
      else if (nullable !== entry.nullable) {
        differences.push(`${entry.table}.${entry.column} is ${nullable ? 'NULL' : 'NOT NULL'} in the database, ${entry.nullable ? 'NULL' : 'NOT NULL'} in the model`);
      }
    }
    return differences;
  } finally {
    await pool.close();
  }
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const password = process.env.MSSQL_SA_PASSWORD ?? '';
  const database = process.env.MSSQL_DATABASE ?? '';
  const run = async (): Promise<number> => {
    if (!password || !database) return compareSnapshot(process.argv.includes('--write'));
    const differences = await compareModelColumnsWithDatabase({ password, database });
    if (differences.length > 0) {
      console.error('Control-plane model columns differ from INFORMATION_SCHEMA:');
      for (const line of differences.slice(0, 40)) console.error(`- ${line}`);
      if (differences.length > 40) console.error(`- … ${differences.length - 40} more`);
      return 1;
    }
    console.log(`Control-plane model columns match INFORMATION_SCHEMA of ${database}.`);
    return 0;
  };
  run().then((code) => process.exit(code), (error: unknown) => {
    const text = error instanceof Error ? error.message : String(error);
    console.error(password ? text.replaceAll(password, '***') : text);
    process.exit(1);
  });
}
