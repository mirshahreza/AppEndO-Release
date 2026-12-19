/**
 * Build the control-plane schema on the CI SQL Server database the way init does (baseline, then any
 * missing model table), then compare the Sequelize model columns with INFORMATION_SCHEMA.
 * The password stays in MSSQL_SA_PASSWORD.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ciSqlServerConnection } from './mssqlCiServer.mjs';

const password = process.env.MSSQL_SA_PASSWORD || '';
const host = process.env.MSSQL_HOST || '127.0.0.1';
const database = process.env.MSSQL_DATABASE || 'AppEndOCi';

if (!password) {
  console.error('MSSQL_SA_PASSWORD is required.');
  process.exit(1);
}

function writeSettings(): string {
  const settingsPath = path.join(os.tmpdir(), `appendo-ci-columns-${process.pid}.json`);
  const example = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'settings.example.json'), 'utf8')) as Record<string, unknown>;
  example.database = {
    provider: 'sqlserver',
    url: `sqlserver://${host};database=${database};user=sa;encrypt=true;trustServerCertificate=true`,
  };
  example.install = { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true };
  const sources = Array.isArray(example.dataSources) ? example.dataSources as Array<Record<string, unknown>> : [];
  if (sources[0]) {
    const next = { ...sources[0] };
    delete next.password;
    delete next.passwordCipher;
    sources[0] = {
      ...next,
      host,
      port: Number(process.env.MSSQL_PORT || 1433),
      database,
      username: 'sa',
      passwordEnvKey: 'MSSQL_SA_PASSWORD',
      encrypt: true,
      trustServerCertificate: true,
      isDefault: true,
      type: 'SQL Server',
    };
    example.dataSources = sources;
  }
  fs.writeFileSync(settingsPath, JSON.stringify(example));
  return settingsPath;
}

async function ensureDatabase(): Promise<void> {
  const sql = (await import('mssql')).default;
  const master = await sql.connect({
    ...ciSqlServerConnection(),
    user: 'sa',
    password,
    database: 'master',
  });
  await master.request().query(`IF DB_ID(N'${database}') IS NULL CREATE DATABASE [${database}]`);
  await master.close();
}

async function main(): Promise<void> {
  await ensureDatabase();
  const settingsPath = writeSettings();
  process.env.APPENDO_SETTINGS_PATH = settingsPath;
  process.env.NODE_ENV = 'production';
  const { ensureControlPlaneInitialized, resetControlPlaneInitState } = await import('../../src/server/db/controlPlaneInit');
  const { closeControlPlaneSequelize } = await import('../../src/server/db/controlPlaneSequelize');
  resetControlPlaneInitState();
  await ensureControlPlaneInitialized(settingsPath, {
    ensureSchema: true,
    seedSampleData: false,
  });
  await closeControlPlaneSequelize().catch(() => undefined);

  const { compareModelColumnsWithDatabase } = await import('./control-plane-model-columns');
  const differences = await compareModelColumnsWithDatabase({ password, database });
  if (differences.length > 0) {
    console.error('Control-plane model columns differ from INFORMATION_SCHEMA:');
    for (const line of differences.slice(0, 40)) console.error(`- ${line}`);
    process.exit(1);
  }
  console.log(`Control-plane model columns match INFORMATION_SCHEMA of ${database}.`);
}

main().catch((error: unknown) => {
  const text = error instanceof Error ? error.message : String(error);
  console.error(text.replaceAll(password, '***'));
  process.exit(1);
});
