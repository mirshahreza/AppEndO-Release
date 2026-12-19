/**
 * Easiest local gate for #357: empty second AppEndO instance (separate SQL DB + settings + port).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ciSqlServerConnection, ciSqlServerUrlHost } from '../ci/mssqlCiServer.mjs';
import {
  LOCAL_NODE2_DATABASE,
  LOCAL_NODE2_DIR,
  LOCAL_NODE2_GATE_MARKER,
  LOCAL_NODE2_HMR_PORT,
  LOCAL_NODE2_NAME,
  LOCAL_NODE2_PORT,
  LOCAL_NODE2_SETTINGS_PATH,
} from './localSecondNodePaths';
import { resolveLocalSqlServerHost } from './parseMainSqlServerHost';

const password = process.env.MSSQL_SA_PASSWORD?.trim() || '';

async function ensureDatabase(host: string): Promise<void> {
  process.env.MSSQL_HOST = host;
  const sql = (await import('mssql')).default;
  const master = await sql.connect({
    ...ciSqlServerConnection(),
    user: 'sa',
    password,
    database: 'master',
  });
  await master.request().query(
    `IF DB_ID(N'${LOCAL_NODE2_DATABASE}') IS NULL CREATE DATABASE [${LOCAL_NODE2_DATABASE}]`,
  );
  await master.close();
}

function writeNode2Settings(host: string): void {
  const examplePath = path.join(process.cwd(), 'settings.example.json');
  const example = JSON.parse(fs.readFileSync(examplePath, 'utf8')) as Record<string, unknown>;
  const url = `sqlserver://${ciSqlServerUrlHost()};database=${LOCAL_NODE2_DATABASE};user=sa;encrypt=true;trustServerCertificate=true`;
  example.database = { provider: 'sqlserver', url };
  example.install = {
    pending: false,
    completedAt: new Date().toISOString(),
    databaseInitialized: true,
    capabilities: ['service', 'platform', 'worker'],
    nodeName: LOCAL_NODE2_NAME,
  };
  example.runtime = {
    ...(example.runtime as Record<string, unknown>),
    nodeEnv: 'development',
    port: LOCAL_NODE2_PORT,
    appUrl: `http://127.0.0.1:${LOCAL_NODE2_PORT}`,
    hmrPort: LOCAL_NODE2_HMR_PORT,
    nodeName: LOCAL_NODE2_NAME,
    capabilities: ['service', 'platform', 'worker'],
  };
  const sources = Array.isArray(example.dataSources)
    ? (example.dataSources as Array<Record<string, unknown>>)
    : [];
  if (sources[0]) {
    const next = { ...sources[0] };
    delete next.password;
    delete next.passwordCipher;
    sources[0] = {
      ...next,
      host,
      port: host.includes('\\') ? 0 : Number(process.env.MSSQL_PORT || 1433),
      database: LOCAL_NODE2_DATABASE,
      username: 'sa',
      passwordEnvKey: 'MSSQL_SA_PASSWORD',
      encrypt: true,
      trustServerCertificate: true,
      isDefault: true,
      type: 'SQL Server',
    };
    example.dataSources = sources;
  }
  fs.mkdirSync(LOCAL_NODE2_DIR, { recursive: true });
  fs.writeFileSync(LOCAL_NODE2_SETTINGS_PATH, JSON.stringify(example, null, 2));
}

async function initializeControlPlane(settingsPath: string): Promise<void> {
  const { resetControlPlaneInitState, ensureControlPlaneInitialized } = await import(
    '../../src/server/db/controlPlaneInit'
  );
  const { ensureBootstrapAdminUser } = await import('../../src/server/domain/users/userRepository');
  const { ensureCredentialVaultTable } = await import(
    '../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel'
  );
  const { ensureRecordEventTables } = await import(
    '../../src/server/domain/record-events/recordEventSequelizeModels'
  );
  const { ensureUserMessageDispatchTables } = await import(
    '../../src/server/domain/user-message-dispatches/userMessageDispatchSequelizeModels'
  );
  const { initializePlatformSettingsCache } = await import(
    '../../src/server/services/settings/platformSettingsCache'
  );
  const { closeControlPlaneSequelize } = await import('../../src/server/db/controlPlaneSequelize');

  resetControlPlaneInitState();
  await ensureControlPlaneInitialized(settingsPath, {
    ensureSchema: true,
    seedSampleData: false,
  });
  await ensureCredentialVaultTable();
  await ensureRecordEventTables();
  await ensureUserMessageDispatchTables();
  await ensureBootstrapAdminUser();
  await initializePlatformSettingsCache(
    {
      security: {
        accessTokenSecret: 'local-node2-access-token-secret',
        refreshTokenSecret: 'local-node2-refresh-token-secret',
      },
    },
    null,
  );
  await closeControlPlaneSequelize().catch(() => undefined);
}

async function main(): Promise<void> {
  if (!password) {
    console.error('[local-node2] Set MSSQL_SA_PASSWORD (same sa login as the primary dev settings).');
    process.exit(1);
  }
  const host = resolveLocalSqlServerHost();
  console.log(`[local-node2] SQL host=${host} database=${LOCAL_NODE2_DATABASE} port=${LOCAL_NODE2_PORT}`);
  await ensureDatabase(host);
  writeNode2Settings(host);
  process.env.APPENDO_SETTINGS_PATH = path.resolve(LOCAL_NODE2_SETTINGS_PATH);
  await initializeControlPlane(LOCAL_NODE2_SETTINGS_PATH);
  fs.writeFileSync(
    LOCAL_NODE2_GATE_MARKER,
    JSON.stringify(
      {
        gate: 'local-two-node-relaxed',
        issue: 357,
        provisionedAt: new Date().toISOString(),
        node2Settings: LOCAL_NODE2_SETTINGS_PATH,
        node2Port: LOCAL_NODE2_PORT,
        node2Database: LOCAL_NODE2_DATABASE,
        nodeName: LOCAL_NODE2_NAME,
      },
      null,
      2,
    ),
  );
  console.log(`[local-node2] Provisioned. Settings: ${LOCAL_NODE2_SETTINGS_PATH}`);
  console.log(`[local-node2] Start: npm run dev:node2`);
  console.log(`[local-node2] Gate smoke: npm run dev:two-node-gate`);
}

main().catch((error) => {
  console.error('[local-node2] provision failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});