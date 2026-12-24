/**
 * Installs one package ZIP on an empty platform, or updates it from an older ZIP, on a throwaway SQL
 * Server database and in a temporary folder. `appendo publish-package` runs it before publishing (#290).
 *
 *   tsx --import ./scripts/tsx-css-register.mjs scripts/ci/package-publish-check.ts --zip <new.zip> [--previous <old.zip>] [--dependency <zip>]...
 *
 * Needs MSSQL_SA_PASSWORD (and MSSQL_HOST). Never touches this checkout's settings, packages or databases.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import sql from 'mssql';
import { ciSqlServerConnection, ciSqlServerUrlHost } from './mssqlCiServer.mjs';

const password = process.env.MSSQL_SA_PASSWORD ?? '';
const flagValues = (name: string): string[] =>
  process.argv.flatMap((item, index) => (item === name && process.argv[index + 1] ? [path.resolve(process.argv[index + 1])] : []));
const newZip = flagValues('--zip')[0];
const previousZip = flagValues('--previous')[0];
const dependencyZips = flagValues('--dependency');

// The name matches what drop-ci-databases.mjs sweeps, should this process be killed.
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const database = `AppEndOCiLocal${stamp}Pkg${process.pid}`;

async function onServer<T>(name: string, run: (pool: sql.ConnectionPool) => Promise<T>): Promise<T> {
  const pool = await new sql.ConnectionPool({ ...ciSqlServerConnection(), user: 'sa', password, database: name }).connect();
  try {
    return await run(pool);
  } finally {
    await pool.close();
  }
}

type TableState = { id: number; rows: number; columns: string[] };

/** The object id changes when a table is dropped and made again, even when it looks the same. */
async function readTables(names: readonly string[]): Promise<Map<string, TableState>> {
  return onServer(database, async (pool) => {
    const found = new Map<string, TableState>();
    for (const name of names) {
      const { recordset } = await pool.request().input('name', sql.NVarChar, name).query<{ id: number; rows: number; col: string }>(`
        SELECT t.object_id AS id, c.name AS col,
          (SELECT SUM(p.rows) FROM sys.partitions p WHERE p.object_id = t.object_id AND p.index_id IN (0, 1)) AS rows
        FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id WHERE t.name = @name`);
      if (recordset[0]) found.set(name, { id: recordset[0].id, rows: Number(recordset[0].rows), columns: recordset.map((row) => row.col) });
    }
    return found;
  });
}

type ZipManifest = { id: string; version: string; capabilities: { db_objects?: Array<{ objectType: string; objectName: string }> } };
const manifestOf = (zip: string): ZipManifest => JSON.parse(new AdmZip(zip).readAsText('package.json')) as ZipManifest;
const tablesOf = (zip: string): string[] =>
  (manifestOf(zip).capabilities.db_objects ?? []).filter((item) => item.objectType === 'table').map((item) => item.objectName);

function preparePlatformFolder(root: string, dir: string): string {
  for (const name of ['package.json', 'settings.example.json', 'tsconfig.json']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  // The committed platform files (page mounts, navigation, shells, built-in functions), as a fresh install has them.
  const committed = execFileSync('git', ['ls-files', '-z', '--', 'workspace', 'runtime/designer'], { cwd: root, encoding: 'utf8' });
  for (const name of committed.split('\0').filter((item) => item && fs.existsSync(path.join(root, item)))) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.copyFileSync(path.join(root, name), path.join(dir, name));
  }
  const settings = JSON.parse(fs.readFileSync(path.join(root, 'settings.example.json'), 'utf8')) as Record<string, unknown>;
  settings.database = {
    provider: 'sqlserver',
    url: `sqlserver://${ciSqlServerUrlHost()};database=${database};user=sa;encrypt=true;trustServerCertificate=true`,
  };
  settings.install = { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true };
  settings.runtime = {
    ...(settings.runtime as Record<string, unknown>),
    accessTokenSecret: 'package-check-access-token-secret',
    refreshTokenSecret: 'package-check-refresh-token-secret',
  };
  const first = Array.isArray(settings.dataSources) ? (settings.dataSources as Array<Record<string, unknown>>)[0] : undefined;
  if (first) {
    const { password: _password, passwordCipher: _cipher, ...rest } = first;
    settings.dataSources = [{
      ...rest,
      host: process.env.MSSQL_HOST || '127.0.0.1',
      port: Number(process.env.MSSQL_PORT || 1433),
      database,
      username: 'sa',
      passwordEnvKey: 'MSSQL_SA_PASSWORD',
      encrypt: true,
      trustServerCertificate: true,
      isDefault: true,
      type: 'SQL Server',
    }];
  }
  const settingsPath = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify(settings));
  return settingsPath;
}

async function installPlatform(settingsPath: string): Promise<void> {
  const { ensureControlPlaneInitialized } = await import('../../src/server/db/controlPlaneInit');
  const { installControlPlaneExtensionSchema } = await import('../../src/server/db/installControlPlaneExtensionSchema');
  const { ensureBootstrapAdminUser } = await import('../../src/server/domain/users/userRepository');
  const { initializeAppSettingsCache } = await import('../../src/server/services/settings/appSettingsCache');
  const { bootstrapPlatformSettingsCaches } = await import('../../src/server/services/settings/bootstrapPlatformSettings');
  await ensureControlPlaneInitialized(settingsPath, { ensureSchema: true, seedSampleData: false });
  await installControlPlaneExtensionSchema({ settingsPath, force: true });
  await initializeAppSettingsCache(await ensureBootstrapAdminUser());
  await bootstrapPlatformSettingsCaches();
}

async function main(): Promise<void> {
  if (!newZip) throw new Error('Pass --zip <package.zip>.');
  if (!password) throw new Error('MSSQL_SA_PASSWORD is required.');
  const root = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-package-check-'));
  let closeDatabase = async (): Promise<void> => undefined;
  try {
    await onServer('master', (pool) => pool.request().query(`CREATE DATABASE [${database}]`));
    const settingsPath = preparePlatformFolder(root, dir);
    process.env.APPENDO_SETTINGS_PATH = settingsPath;
    process.env.PACKAGE_STORAGE_ROOT = path.join(dir, 'packages-storage');
    process.env.PACKAGE_AUTO_DEPLOY = 'true';
    // Modules read the working folder when they load, so they are imported only after this.
    process.chdir(dir);
    closeDatabase = (await import('../../src/server/db/controlPlaneSequelize')).closeControlPlaneSequelize;
    await installPlatform(settingsPath);

    const { uploadPackageArtifact } = await import('../../src/core/packages/PackageArtifactService');
    const { getDefaultPackageLifecycleCoordinator } = await import('../../src/server/services/package-runtime/packageLifecycle.service');
    const lifecycle = getDefaultPackageLifecycleCoordinator();
    const actor = 'package-check';
    const upload = async (zip: string): Promise<{ id: string; version: string }> => {
      const result = await uploadPackageArtifact(fs.readFileSync(zip), path.basename(zip), actor);
      if (!result.success) throw new Error(`Upload of ${path.basename(zip)} failed: ${result.error}\n${('details' in result ? result.details ?? [] : []).join('\n')}`);
      return manifestOf(zip);
    };
    const run = async (action: 'install' | 'reinstall', zip: string): Promise<void> => {
      const { id, version } = await upload(zip);
      const result = await lifecycle[action](id, actor, { version });
      if (!result.success) throw new Error(`${action} of ${id} ${version} failed: ${result.error}\n${(result.details ?? []).join('\n')}${'restoredVersion' in result && result.restoredVersion ? `\nVersion ${result.restoredVersion} was put back.` : ''}`);
      if ('changedDbScripts' in result && result.changedDbScripts?.length) {
        throw new Error(`These database scripts changed but were not run on update: ${result.changedDbScripts.join(', ')}. Add a new script, or mark them "rerunnable".`);
      }
    };

    for (const zip of dependencyZips) await run('install', zip);
    if (previousZip) await run('install', previousZip);
    const before = await readTables(previousZip ? tablesOf(previousZip) : []);
    await run(previousZip ? 'reinstall' : 'install', newZip);

    const { readInstallState } = await import('../../src/core/packages/PackageFileStore');
    const { id, version } = manifestOf(newZip);
    const state = readInstallState(id);
    if (state?.activeVersion !== version) throw new Error(`${id} ${version} is not the active version after the ${previousZip ? 'update' : 'install'}.`);
    const after = await readTables(tablesOf(newZip));
    if (previousZip) {
      const kept = await readTables([...before.keys()]);
      for (const [name, old] of before) {
        const now = kept.get(name);
        if (!now || now.id !== old.id) throw new Error(`The update dropped the table ${name}.`);
        if (now.rows < old.rows) throw new Error(`The update removed rows of ${name}.`);
        const lost = old.columns.filter((column) => !now.columns.includes(column));
        if (lost.length > 0) throw new Error(`The update removed columns of ${name}: ${lost.join(', ')}.`);
      }
    }
    console.log(previousZip
      ? `OK update ${id} ${manifestOf(previousZip).version} -> ${version}: ${before.size} older table(s) kept.`
      : `OK install ${id} ${version} on an empty platform: ${after.size} of ${tablesOf(newZip).length} declared table(s) found by name.`);
  } finally {
    await closeDatabase().catch(() => undefined);
    process.chdir(root);
    await onServer('master', (pool) => pool.request().query(
      `IF DB_ID(N'${database}') IS NOT NULL BEGIN ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]; END`,
    )).catch((error: unknown) => console.error(`Could not drop ${database}: ${error instanceof Error ? error.message : String(error)}`));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().then(() => process.exit(0), (error: unknown) => {
  // Connection errors of mssql do not carry the password, and masking a short one would garble the text.
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
