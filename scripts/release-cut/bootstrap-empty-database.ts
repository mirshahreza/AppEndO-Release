/**
 * Empty-database bootstrap, run by `appendo-server.sh db` (as db/tasks/bootstrap-empty-database.cjs) only when the
 * target database has no user tables yet, before the numbered changes. Same order as the tested CI install
 * (scripts/ci/mssql-product-e2e.ts): the control-plane baseline (changes/baseline/0000_baseline.sql, shipped as
 * db/baseline/0000_baseline.sql), control-plane init, the Sequelize feature tables, the builtin
 * admin stub, and the extension schema including the private-vertical core tables (vertical_product_schema.sqlserver.sql).
 * APPENDO_DB_BOOTSTRAP_VERTICAL=0 leaves the private-vertical core out: the @appendo/platform tarball's
 * `appendo-platform db` sets it, since a package installs its own schema.
 *
 * Refuses a database that already has a user table, and refuses the legacy MembersV2 host (no connection is opened
 * there; the release also preloads no-legacy-guard.cjs). Never runs ETL, never reads the legacy source, no backups,
 * no SQL Server settings.
 *
 *   APPENDO_SETTINGS_PATH=<settings.json> node bootstrap-empty-database.cjs [baseline.sql]
 */
import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

import { resolveActiveSettingsPath } from '../../src/server/config/settingsFile';
import { readControlPlaneDatabaseSettings } from '../../src/server/db/controlPlaneDatabase';
import { buildMssqlConfigFromControlPlaneUrl } from '../../src/server/db/mssqlControlPlaneConfig';
import { ensureControlPlaneInitialized, resetControlPlaneInitState } from '../../src/server/db/controlPlaneInit';
import { installControlPlaneExtensionSchema } from '../../src/server/db/installControlPlaneExtensionSchema';
import { closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';
import { ensureCredentialVaultTable } from '../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel';
import { ensureRecordEventTables } from '../../src/server/domain/record-events/recordEventSequelizeModels';
import { ensureUserMessageDispatchTables } from '../../src/server/domain/user-message-dispatches/userMessageDispatchSequelizeModels';
import { ensureBootstrapAdminUser } from '../../src/server/domain/users/userRepository';
import { assertChangeTargetIsNotLegacy } from './numberedChanges';

const log = (message: string) => console.log(`[empty-db bootstrap] ${new Date().toISOString()} ${message}`);

export function resolveBaselinePath(argv: readonly string[], env: NodeJS.ProcessEnv, dir: string | undefined): string {
  const candidates = [argv[0], env.APPENDO_DB_BASELINE, dir ? path.join(dir, '..', 'baseline', '0000_baseline.sql') : undefined];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  throw new Error('control-plane baseline not found (db/baseline/0000_baseline.sql or APPENDO_DB_BASELINE)');
}

const step = async (label: string, run: () => Promise<unknown>) => {
  const started = Date.now();
  await run();
  log(`${label}: ${((Date.now() - started) / 1000).toFixed(1)}s`);
};

/** The private-vertical core is on unless APPENDO_DB_BOOTSTRAP_VERTICAL is 0 (the deploy archive keeps it on). */
export const bootstrapIncludesVertical = (env: NodeJS.ProcessEnv): boolean => env.APPENDO_DB_BOOTSTRAP_VERTICAL?.trim() !== '0';

export async function bootstrapEmptyDatabase(baselinePath: string, vertical = bootstrapIncludesVertical(process.env)): Promise<void> {
  const settingsPath = resolveActiveSettingsPath();
  const settings = readControlPlaneDatabaseSettings(settingsPath);
  if (settings.provider !== 'sqlserver') throw new Error(`engine ${settings.provider} has no empty-database bootstrap`);
  assertChangeTargetIsNotLegacy(settings.url);
  const config = buildMssqlConfigFromControlPlaneUrl(settings.url);
  config.options = { ...config.options, appName: 'appendo:release:bootstrap' };
  const pool = await new sql.ConnectionPool(config).connect();
  try {
    const rows = (await pool.request().query<{ n: number }>('SELECT COUNT(*) AS n FROM sys.tables WHERE is_ms_shipped = 0')).recordset;
    const n = Number(rows[0]?.n ?? 0);
    if (n > 0) throw new Error(`the database already has ${n} user table(s); the empty-database bootstrap runs only on an empty database. Nothing was changed.`);
    await step('control-plane baseline', () => pool.request().batch(fs.readFileSync(baselinePath, 'utf8')));
  } finally {
    await pool.close();
  }
  resetControlPlaneInitState();
  await step('control-plane init (schema from the baseline)', () => ensureControlPlaneInitialized(settingsPath, { ensureSchema: false, seedSampleData: false }));
  await step('credential vault table', () => ensureCredentialVaultTable());
  await step('record event tables', () => ensureRecordEventTables());
  await step('message dispatch tables', () => ensureUserMessageDispatchTables());
  await step('builtin admin stub', () => ensureBootstrapAdminUser());
  await step(vertical ? 'extension schema (Sequelize features + private-vertical core)' : 'extension schema (Sequelize features)', () => installControlPlaneExtensionSchema({ settingsPath, vertical, force: true }));
  log('done');
}

const isMain = Boolean(process.argv[1]?.includes('bootstrap-empty-database'));
if (isMain) {
  const dir = typeof __dirname === 'string' ? __dirname : undefined;
  Promise.resolve()
    .then(() => bootstrapEmptyDatabase(resolveBaselinePath(process.argv.slice(2), process.env, dir)))
    .catch((error: unknown) => {
      const e = error as Error & { errors?: unknown[]; cause?: unknown; originalError?: unknown };
      console.error(`[empty-db bootstrap] failed: ${e instanceof Error ? (e.message || e.name) : String(error)}`);
      for (const inner of [...(e?.errors ?? []), e?.cause, e?.originalError].filter(Boolean)) console.error(`  caused by: ${inner instanceof Error ? inner.message : String(inner)}`);
      if (e instanceof Error && e.stack) console.error(e.stack.split(/\r?\n/).slice(0, 6).join('\n'));
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeControlPlaneSequelize().catch(() => undefined);
      process.exit(process.exitCode ?? 0);
    });
}
