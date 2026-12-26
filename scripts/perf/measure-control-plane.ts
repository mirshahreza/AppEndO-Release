/**
 * #326 — performance of dist/server.cjs on SQL Server with a fixed load (seedLoad.ts): time, query count and database
 * time per endpoint, event-loop delay, compiled plans, and the costliest queries from Query Store. Measures twice:
 * with PARAMETERIZATION SIMPLE (the default) and FORCED.
 *
 * Needs `npm run build:app`, MSSQL_SA_PASSWORD (never printed) and MSSQL_DATABASE, a new throwaway database named
 * AppEndOCiLocal<stamp>...; drop it after with scripts/ci/drop-ci-databases.mjs. The settings.json here is put back at the end.
 *
 *   npm run benchmark:sqlserver -- [--runs 20] [--json docs/perf/p-326-sqlserver.json]
 */
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';
import sql from 'mssql';
import { protectDeveloperSettings } from '../ci/ciDeveloperSettings.mjs';
import { ciSqlServerConnection, ciSqlServerUrlHost } from '../ci/mssqlCiServer.mjs';

const flag = (name: string, fallback: string): string => {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] ?? fallback : fallback;
};
const runs = flag('--runs', '20');
const jsonPath = flag('--json', '');
const password = process.env.MSSQL_SA_PASSWORD || '';
const database = process.env.MSSQL_DATABASE || '';
const port = process.env.E2E_PORT || '3029';
const baseUrl = `http://127.0.0.1:${port}`;
const adminPassword = crypto.randomBytes(12).toString('base64url');
const secret = (): string => crypto.randomBytes(32).toString('hex');
if (!password || !/^AppEndOCiLocal\d{14}[A-Za-z0-9]*$/.test(database)) {
  console.error('MSSQL_SA_PASSWORD and MSSQL_DATABASE=AppEndOCiLocal<14 digits>... are required.');
  process.exit(1);
}

const connect = (name: string) => new sql.ConnectionPool({
  ...ciSqlServerConnection(), user: 'sa', password, database: name, requestTimeout: 120_000,
}).connect();

const writeSettings = (): string => {
  const settingsPath = path.join(process.cwd(), 'settings.json');
  const settings = JSON.parse(fs.readFileSync('settings.example.json', 'utf8'));
  settings.database = { provider: 'sqlserver', url: `sqlserver://${ciSqlServerUrlHost()};database=${database};user=sa;encrypt=true;trustServerCertificate=true` };
  settings.install = { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true };
  settings.runtime = { ...settings.runtime, nodeEnv: 'production', port: Number(port), appUrl: baseUrl, accessTokenSecret: secret(), refreshTokenSecret: secret() };
  const { password: _password, passwordCipher: _cipher, ...source } = settings.dataSources[0];
  settings.dataSources = [{
    ...source, host: process.env.MSSQL_HOST || '127.0.0.1', port: Number(process.env.MSSQL_PORT || 1433), database, username: 'sa',
    passwordEnvKey: 'MSSQL_SA_PASSWORD', encrypt: true, trustServerCertificate: true, isDefault: true, type: 'SQL Server',
  }];
  protectDeveloperSettings(settingsPath);
  fs.writeFileSync(settingsPath, JSON.stringify(settings));
  return settingsPath;
};

/** Installs the schema the way the app does, an admin with a password of this run, and the load. */
const install = async (settingsPath: string): Promise<void> => {
  const { ensureControlPlaneInitialized, resetControlPlaneInitState } = await import('../../src/server/db/controlPlaneInit');
  const { installControlPlaneExtensionSchema } = await import('../../src/server/db/installControlPlaneExtensionSchema');
  const { closeControlPlaneSequelize } = await import('../../src/server/db/controlPlaneSequelize');
  const { ensureCredentialVaultTable } = await import('../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel');
  const { ensureBootstrapAdminUser } = await import('../../src/server/domain/users/userRepository');
  const { getUserModel } = await import('../../src/server/domain/users/userSequelizeModels');
  const { initializePlatformSettingsCache } = await import('../../src/server/services/settings/platformSettingsCache');
  const { readPlatformBlobSeedsFromExample } = await import('../../src/server/services/settings/platformSettingsSeed');
  const { seedLoad } = await import('./seedLoad');
  resetControlPlaneInitState();
  await ensureControlPlaneInitialized(settingsPath, { ensureSchema: true, seedSampleData: false });
  await ensureCredentialVaultTable();
  const adminId = Number(await ensureBootstrapAdminUser());
  // Without an email the server takes the row for the install stub and gives it a new password at boot.
  await getUserModel().update({ passwordHash: bcrypt.hashSync(adminPassword, 10), email: 'perf-admin@example.com' }, { where: { username: 'admin' } });
  const seeds = readPlatformBlobSeedsFromExample();
  seeds.security = { ...(seeds.security ?? {}), accessTokenSecret: secret(), refreshTokenSecret: secret() };
  await initializePlatformSettingsCache(seeds, adminId);
  await installControlPlaneExtensionSchema({ settingsPath, force: true });
  await seedLoad(adminId);
  await closeControlPlaneSequelize();
};

const call = async (cookie: string, route: string, body?: unknown): Promise<{ data: Record<string, unknown>; response: Response }> => {
  const response = await fetch(`${baseUrl}${route}`, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${route} answered ${response.status}: ${text.slice(0, 300)}`);
  return { data: (JSON.parse(text) as { data?: Record<string, unknown> }).data ?? {}, response };
};

const waitReady = async (): Promise<void> => {
  for (const deadline = Date.now() + 120_000; Date.now() < deadline;) {
    const response = await fetch(`${baseUrl}/api/ready`).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('/api/ready was not ready within 120s');
};

/** 100 data models and one published list over the jobs table. */
const createDataApi = async (cookie: string, dataSourceId: string, db: sql.ConnectionPool): Promise<string> => {
  const tables = (await db.request().query<{ name: string }>("SELECT TOP (100) name FROM sys.tables WHERE name LIKE 'base[_]%' ORDER BY CASE name WHEN 'base_jobs' THEN 0 ELSE 1 END, name")).recordset;
  let jobsModel = '';
  for (const { name } of tables) {
    const { data } = await call(cookie, '/api/data-api/models/import', { dataSourceId, schema: 'dbo', objectName: name, objectType: 'TABLE' });
    if (name === 'base_jobs') jobsModel = String(data.id);
  }
  console.log(`Data models: ${tables.length}`);
  const basePath = '/api/perf/jobs';
  const read = ['id', 'job_type', 'status', 'created_at'];
  const list = {
    id: 'op_perf_list', method: 'GET', kind: 'list', pathPattern: basePath, enabled: true, fields: { read },
    query: { allowFilter: true, allowSort: true, maxPageSize: 100, defaultPageSize: 20 },
    // Publishing needs a chat description.
    chatDescription: {
      summary: 'Lists the jobs of the measurement.',
      purpose: 'Measures one Data API list.',
      title: { en: 'Jobs', fa: 'Jobs', ar: 'Jobs' },
      examples: { en: ['List jobs'], fa: ['List jobs', 'Show jobs'], ar: ['List jobs'] },
      outputFields: Object.fromEntries(read.map((name) => [name, `The ${name} column.`])),
    },
  };
  const { data } = await call(cookie, '/api/data-api/definitions', { edgeModelId: jobsModel, key: 'perf-jobs', label: 'Perf jobs', basePath, operations: [list] });
  await call(cookie, `/api/data-api/definitions/${String(data.id)}/publish`, {});
  return basePath;
};

const counters = async (db: sql.ConnectionPool) => (await db.request().query<{ compilations: number; batches: number; singleUsePlans: number; singleUseKb: number; plans: number }>(`
  SELECT
    (SELECT cntr_value FROM sys.dm_os_performance_counters WHERE counter_name = 'SQL Compilations/sec') AS compilations,
    (SELECT cntr_value FROM sys.dm_os_performance_counters WHERE counter_name = 'Batch Requests/sec') AS batches,
    SUM(CASE WHEN p.usecounts = 1 THEN 1 ELSE 0 END) AS singleUsePlans,
    SUM(CASE WHEN p.usecounts = 1 THEN p.size_in_bytes / 1024 ELSE 0 END) AS singleUseKb,
    COUNT(*) AS plans
  FROM sys.dm_exec_cached_plans p
  CROSS APPLY (SELECT CONVERT(int, value) AS dbid FROM sys.dm_exec_plan_attributes(p.plan_handle) WHERE attribute = 'dbid') a
  WHERE a.dbid = DB_ID()`)).recordset[0]!;

const topQueries = async (db: sql.ConnectionPool) => {
  await db.request().query('EXEC sys.sp_query_store_flush_db');
  return (await db.request().query(`
    SELECT TOP (20) SUM(rs.count_executions) AS executions, CAST(SUM(rs.avg_duration * rs.count_executions) / 1000 AS int) AS totalMs,
      CAST(MAX(rs.max_duration) / 1000 AS int) AS maxMs, CAST(SUM(rs.avg_logical_io_reads * rs.count_executions) / SUM(rs.count_executions) AS int) AS avgReads,
      COUNT(DISTINCT p.plan_id) AS plans, LEFT(MAX(t.query_sql_text), 400) AS text
    FROM sys.query_store_query q
    JOIN sys.query_store_query_text t ON t.query_text_id = q.query_text_id
    JOIN sys.query_store_plan p ON p.query_id = q.query_id
    JOIN sys.query_store_runtime_stats rs ON rs.plan_id = p.plan_id
    WHERE t.query_sql_text NOT LIKE '%query_store%' AND t.query_sql_text NOT LIKE '%dm_exec%'
    GROUP BY q.query_hash ORDER BY SUM(rs.avg_duration * rs.count_executions) DESC`)).recordset;
};

const main = async (): Promise<void> => {
  const master = await connect('master');
  await master.request().query(`CREATE DATABASE [${database}]`);
  // AUTO, the mode for a real server, leaves out most queries of a run this short.
  await master.request().query(`ALTER DATABASE [${database}] SET QUERY_STORE = ON (OPERATION_MODE = READ_WRITE, QUERY_CAPTURE_MODE = ALL)`);
  const settingsPath = writeSettings();
  process.env.APPENDO_SETTINGS_PATH = settingsPath;
  process.env.NODE_ENV = 'production';
  process.env.APPENDO_CREDENTIAL_MASTER_KEY ||= secret();
  await install(settingsPath);

  const probeFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-perf-')), 'event-loop.jsonl');
  const server = spawn(process.execPath, ['--import', pathToFileURL(path.resolve('scripts/perf/eventLoopProbe.mjs')).href, 'dist/server.cjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PORT: port, EVENT_LOOP_PROBE_FILE: probeFile },
  });
  const db = await connect(database);
  try {
    await waitReady();
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: 'admin', password: adminPassword }),
    });
    if (!login.ok) throw new Error(`login answered ${login.status}`);
    const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as { dataSources: Array<{ id: string }> };
    const listPath = await createDataApi(cookie, settings.dataSources[0]!.id, db);

    const measured: Record<string, unknown> = {};
    for (const mode of ['SIMPLE', 'FORCED']) {
      // Also empties the plan cache of this database, so both rounds start alike.
      await master.request().query(`ALTER DATABASE [${database}] SET PARAMETERIZATION ${mode}`);
      await db.request().query('ALTER DATABASE SCOPED CONFIGURATION CLEAR PROCEDURE_CACHE');
      await db.request().query('ALTER DATABASE CURRENT SET QUERY_STORE CLEAR ALL');
      const before = await counters(db);
      const startedAt = Date.now();
      const resultFile = path.join(path.dirname(probeFile), `${mode}.json`);
      const { stdout } = await promisify(execFile)(process.execPath, [
        '--import', 'tsx', 'scripts/benchmark-api.ts', baseUrl, '--runs', runs, '--warmup', '2', '--data-api', listPath, '--json', resultFile,
      ], { env: { ...process.env, BENCHMARK_COOKIE: cookie }, maxBuffer: 1e8 }).catch((error: { stdout?: string }) => {
        console.error(error.stdout);
        throw new Error('The benchmark had failures.');
      });
      const endedAt = Date.now();
      const after = await counters(db);
      const delays = fs.readFileSync(probeFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { at: number; maxMs: number })
        .filter((row) => row.at >= startedAt && row.at <= endedAt).map((row) => row.maxMs).sort((a, b) => a - b);
      console.log(`\nPARAMETERIZATION ${mode}\n${stdout}`);
      const summary = {
        // The two counters are of the whole instance: run this with nothing else on it.
        compilations: after.compilations - before.compilations,
        batches: after.batches - before.batches,
        plans: after.plans,
        singleUsePlans: after.singleUsePlans,
        singleUseKb: after.singleUseKb,
        eventLoopDelayMaxMs: delays.at(-1),
        eventLoopDelayMedianOfSecondsMs: delays[Math.floor(delays.length / 2)],
      };
      console.table(summary);
      const queries = await topQueries(db);
      console.table(queries.map((row) => ({ ...row, text: String(row.text).replace(/\s+/g, ' ').slice(0, 110) })));
      measured[mode] = { ...summary, endpoints: (JSON.parse(fs.readFileSync(resultFile, 'utf8')) as { summary: unknown }).summary, topQueries: queries };
    }
    if (jsonPath) fs.writeFileSync(jsonPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), runs: Number(runs), ...measured }, null, 2)}\n`);
  } finally {
    server.kill('SIGTERM');
    await db.close();
    await master.close();
  }
};

main().then(() => process.exit(0), (error: unknown) => {
  console.error((error instanceof Error ? error.stack ?? error.message : String(error)).replaceAll(password, '***'));
  process.exit(1);
});
