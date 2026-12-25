/**
 * Install the control-plane schema, boot dist/server.cjs in production, and record
 * milliseconds from process start until GET /api/ready. Password stays in the environment.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { protectDeveloperSettings } from './ciDeveloperSettings.mjs';
import { ciSqlServerConnection, ciSqlServerUrlHost } from './mssqlCiServer.mjs';

const password = process.env.MSSQL_SA_PASSWORD || '';
const host = process.env.MSSQL_HOST || '127.0.0.1';
const database = process.env.MSSQL_DATABASE || 'AppEndOCi';
const port = process.env.E2E_PORT || '3018';

if (!password) {
  console.error('MSSQL_SA_PASSWORD is required.');
  process.exit(1);
}

function writeSettings(): string {
  const settingsPath = path.join(process.cwd(), 'settings.json');
  const example = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'settings.example.json'), 'utf8')) as Record<string, unknown>;
  example.database = {
    provider: 'sqlserver',
    url: `sqlserver://${ciSqlServerUrlHost()};database=${database};user=sa;encrypt=true;trustServerCertificate=true`,
  };
  example.install = { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true };
  example.runtime = {
    ...(example.runtime as Record<string, unknown>),
    nodeEnv: 'production',
    port: Number(port),
    appUrl: `http://127.0.0.1:${port}`,
    accessTokenSecret: 'ci-startup-access-token-secret-0123456789',
    refreshTokenSecret: 'ci-startup-refresh-token-secret-0123456789',
  };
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
  protectDeveloperSettings(settingsPath);
  fs.writeFileSync(settingsPath, JSON.stringify(example));
  return settingsPath;
}

async function waitReady(baseUrl: string): Promise<number> {
  const started = Date.now();
  const deadline = started + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/ready`);
      if (response.ok) {
        const body = await response.json() as { status?: string };
        if (body.status === 'ready') return Date.now() - started;
      }
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`/api/ready was not ready within 120s`);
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
  // Production keeps its session secrets in the credential vault, which needs a master key.
  process.env.APPENDO_CREDENTIAL_MASTER_KEY ||= crypto.randomBytes(32).toString('hex');
  const { ensureControlPlaneInitialized, resetControlPlaneInitState } = await import('../../src/server/db/controlPlaneInit');
  const { closeControlPlaneSequelize } = await import('../../src/server/db/controlPlaneSequelize');
  resetControlPlaneInitState();
  await ensureControlPlaneInitialized(settingsPath, {
    ensureSchema: true,
    seedSampleData: false,
  });
  const { initializePlatformSettingsCache } = await import('../../src/server/services/settings/platformSettingsCache');
  await initializePlatformSettingsCache({
    security: {
      accessTokenSecret: 'ci-startup-access-token-secret-0123456789',
      refreshTokenSecret: 'ci-startup-refresh-token-secret-0123456789',
    },
  }, null);
  await closeControlPlaneSequelize().catch(() => undefined);

  const server = spawn(process.execPath, ['dist/server.cjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: port,
      APPENDO_SETTINGS_PATH: settingsPath,
    },
  });
  try {
    const startupMs = await waitReady(`http://127.0.0.1:${port}`);
    const line = `Prod startup (process start to /api/ready): ${startupMs} ms`;
    console.log(line);
    // Regression guard: the bundled server must also answer /api/boot (a missing bundled
    // module surfaced there as a 500 while /api/ready stayed green).
    const boot = await fetch(`http://127.0.0.1:${port}/api/boot`);
    if (boot.status !== 200) {
      throw new Error(`GET /api/boot returned ${boot.status}: ${(await boot.text()).slice(0, 300)}`);
    }
    console.log('Prod /api/boot: 200');
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Startup\n- ${line}\n- /api/boot: 200\n`);
    }
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((error: unknown) => {
  const text = error instanceof Error ? error.message : String(error);
  console.error(text.replaceAll(password, '***'));
  process.exit(1);
});
