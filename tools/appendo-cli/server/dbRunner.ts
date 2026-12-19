/**
 * appendo-db: the database half of a release, bundled into every archive as db/appendo-db.cjs.
 * Runs only the prebuilt steps in the archive. Never connects to the legacy source, never runs ETL,
 * never changes SQL Server settings, takes no backups.
 *
 *   apply      [--contract] [--live-artifact <file>]   additive changes + seeds; contract steps only with --contract
 *   check-min  --artifact <file>                        exit 3 when the database is behind this app
 *   verify                                              exit 4 when an applied step's checksum changed
 *   is-empty                                            exit 0 when the database has no user table, 5 otherwise
 */
import fs from 'node:fs';
import path from 'node:path';

export type Step = { id: string; fileName: string; checksum: string; kind: 'change' | 'seed'; contract: boolean; packageId: string };
export type Applied = { id: string; checksum: string };
export type Db = { exec: (sql: string) => Promise<void>; query: <T>(sql: string) => Promise<T[]> };

const LEDGER_TABLE: Record<Step['kind'], string> = { change: 'appendo_numbered_changes', seed: 'appendo_numbered_seeds' };

const ensureLedgerSql = (table: string) => `
IF OBJECT_ID(N'dbo.${table}', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.${table} (
    change_id NVARCHAR(16) NOT NULL CONSTRAINT PK_${table} PRIMARY KEY,
    checksum CHAR(64) NOT NULL,
    applied_at DATETIME2 NOT NULL CONSTRAINT DF_${table}_applied_at DEFAULT SYSUTCDATETIME()
  );
END`;

const recordSql = (table: string, s: Step) => {
  if (!/^\d+$/.test(s.id) || !/^[0-9a-f]{64}$/.test(s.checksum)) throw new Error(`bad step ${s.fileName}`);
  return `IF EXISTS (SELECT 1 FROM dbo.${table} WHERE change_id = N'${s.id}')
  UPDATE dbo.${table} SET checksum = '${s.checksum}', applied_at = SYSUTCDATETIME() WHERE change_id = N'${s.id}';
ELSE INSERT INTO dbo.${table} (change_id, checksum) VALUES (N'${s.id}', '${s.checksum}');`;
};

export async function readApplied(db: Db, kind: Step['kind']): Promise<Applied[]> {
  const table = LEDGER_TABLE[kind];
  const rows = await db.query<{ change_id: string; checksum: string }>(
    `IF OBJECT_ID(N'dbo.${table}', N'U') IS NULL SELECT CAST(NULL AS NVARCHAR(16)) AS change_id, CAST(NULL AS CHAR(64)) AS checksum WHERE 1 = 0 ELSE SELECT change_id, checksum FROM dbo.${table}`,
  );
  return rows.map((r) => ({ id: String(r.change_id), checksum: String(r.checksum).trim() }));
}

/** Applied steps whose file changed since (a migration hash that was touched): stop, never re-run silently. */
export function changedApplied(steps: readonly Step[], applied: readonly Applied[]): string[] {
  const byId = new Map(applied.map((a) => [a.id, a.checksum]));
  return steps.filter((s) => s.kind === 'change' && byId.has(s.id) && byId.get(s.id) !== s.checksum).map((s) => s.fileName);
}

export type ApplyResult = { applied: string[]; skippedContract: string[]; heldBack: string[] };

export type Requirement = { table: string; column?: string };
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** `-- requires: dbo.table, dbo.table.column` header lines of a change file. */
export function readRequires(text: string): Requirement[] {
  const out: Requirement[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*--\s*requires:\s*(.+)$/i.exec(line);
    if (!m) continue;
    for (const raw of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
      const parts = raw.split('.');
      if (parts[0].toLowerCase() === 'dbo') parts.shift();
      if (parts.length < 1 || parts.length > 2 || !parts.every((p) => IDENT.test(p))) throw new Error(`bad requires entry: ${raw}`);
      out.push(parts.length === 2 ? { table: parts[0], column: parts[1] } : { table: parts[0] });
    }
  }
  return out;
}

/** True when every required table (and column) exists. Names are checked by readRequires. */
export async function requirementsMet(db: Db, reqs: readonly Requirement[]): Promise<boolean> {
  if (reqs.length === 0) return true;
  const checks = reqs.map((r) => (r.column
    ? `COL_LENGTH(N'dbo.${r.table}', N'${r.column}') IS NOT NULL`
    : `OBJECT_ID(N'dbo.${r.table}', N'U') IS NOT NULL`)).join(' AND ');
  const rows = await db.query<{ ok: number }>(`SELECT CASE WHEN ${checks} THEN 1 ELSE 0 END AS ok`);
  return Number(rows[0]?.ok ?? 0) === 1;
}

/**
 * Pending = never applied. Normal run: every pending non-contract change, then pending seeds.
 * `--contract`: only pending contract changes, and only those the live app was built with
 * (`knownContractSteps` in its archive), so no running app still needs what they remove.
 */
export async function applySteps(db: Db, steps: readonly Step[], read: (step: Step) => string, options: { contract: boolean; liveKnownContract: readonly string[] | null }): Promise<ApplyResult> {
  const result: ApplyResult = { applied: [], skippedContract: [], heldBack: [] };
  const changed = changedApplied(steps, await readApplied(db, 'change'));
  if (changed.length > 0) throw new Error(`applied steps were edited after they ran: ${changed.join(', ')}. Add a new numbered change instead.`);
  for (const kind of ['change', 'seed'] as const) {
    const done = new Set((await readApplied(db, kind)).map((a) => a.id));
    const pending = steps.filter((s) => s.kind === kind && !done.has(s.id));
    if (pending.length === 0) continue;
    await db.exec(ensureLedgerSql(LEDGER_TABLE[kind]));
    for (const s of pending) {
      if (s.contract !== options.contract) {
        if (s.contract) result.skippedContract.push(s.fileName);
        continue;
      }
      if (s.contract && !(options.liveKnownContract ?? []).includes(s.id)) {
        throw new Error(`${s.fileName} removes something the live app may still use (the live app was not built with it). Release the app first, then run db --contract.`);
      }
      const text = read(s);
      // A change whose required table/column is missing yet (an empty database before its install steps) is held back,
      // not recorded, and retried by the next pass or run. Recording it would skip it forever.
      if (!(await requirementsMet(db, readRequires(text)))) {
        result.heldBack.push(s.fileName);
        continue;
      }
      await db.exec(text);
      await db.exec(recordSql(LEDGER_TABLE[kind], s));
      result.applied.push(s.fileName);
    }
  }
  return result;
}

export async function missingForApp(db: Db, minimum: Record<string, string>): Promise<string[]> {
  const applied = new Set((await readApplied(db, 'change')).map((a) => a.id));
  return Object.entries(minimum).filter(([, id]) => !applied.has(id)).map(([pkg, id]) => `${pkg} needs change ${id}`);
}

const arg = (argv: string[], name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function openDb(settingsPath: string): Promise<Db & { close: () => Promise<void> }> {
  const { readControlPlaneDatabaseSettings } = await import('../../../src/server/db/controlPlaneDatabase');
  const { buildMssqlConfigFromControlPlaneUrl } = await import('../../../src/server/db/mssqlControlPlaneConfig');
  const { assertChangeTargetIsNotLegacy } = await import('../../../scripts/release-cut/numberedChanges');
  const settings = readControlPlaneDatabaseSettings(settingsPath);
  if (settings.provider !== 'sqlserver') throw new Error(`engine ${settings.provider} has no release runner yet`);
  assertChangeTargetIsNotLegacy(settings.url);
  // In the bundled cjs runner `require` honours NODE_PATH (the slot's node_modules); `import()` would not.
  const mod = (typeof require === 'function' ? require('mssql') : await import('mssql')) as typeof import('mssql') & { default?: typeof import('mssql') };
  const sql = mod.default ?? mod;
  const config = buildMssqlConfigFromControlPlaneUrl(settings.url);
  config.options = { ...config.options, appName: 'appendo:release:db' };
  const pool = await new sql.ConnectionPool(config).connect();
  return {
    exec: async (text) => { await pool.request().batch(text); },
    query: async <T>(text: string) => ((await pool.request().query(text)).recordset ?? []) as T[],
    close: () => pool.close(),
  };
}

export async function runDbCli(argv: string[]): Promise<number> {
  const [cmd] = argv;
  const stepsDir = arg(argv, '--steps') ?? path.join(__dirname);
  const settingsPath = arg(argv, '--settings');
  if (!settingsPath) throw new Error('--settings is required');
  if (cmd === 'check-target') {
    // Reads settings only (no connection): db tasks run only when the target is not the legacy database.
    const { readControlPlaneDatabaseSettings } = await import('../../../src/server/db/controlPlaneDatabase');
    const { assertChangeTargetIsNotLegacy } = await import('../../../scripts/release-cut/numberedChanges');
    assertChangeTargetIsNotLegacy(readControlPlaneDatabaseSettings(settingsPath).url);
    console.log('target is not the legacy database');
    return 0;
  }
  const steps = JSON.parse(fs.readFileSync(path.join(stepsDir, 'steps.json'), 'utf8')) as Step[];
  const db = await openDb(settingsPath);
  try {
    if (cmd === 'apply') {
      const live = arg(argv, '--live-artifact');
      const liveKnown = live && fs.existsSync(live) ? ((JSON.parse(fs.readFileSync(live, 'utf8')) as { knownContractSteps?: string[] }).knownContractSteps ?? []) : null;
      const r = await applySteps(db, steps, (s) => fs.readFileSync(path.join(stepsDir, s.kind === 'seed' ? 'seeds' : 'changes', s.fileName), 'utf8'), {
        contract: argv.includes('--contract'),
        liveKnownContract: liveKnown,
      });
      console.log(`applied ${r.applied.length}: ${r.applied.join(', ') || '-'}${r.skippedContract.length ? `; contract steps waiting for db --contract: ${r.skippedContract.join(', ')}` : ''}${r.heldBack.length ? `; held back (required objects missing, not recorded): ${r.heldBack.join(', ')}` : ''}`);
      return 0;
    }
    if (cmd === 'is-empty') {
      // exit 0 when the database has no user table (empty-database bootstrap), 5 otherwise
      const rows = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM sys.tables WHERE is_ms_shipped = 0');
      const n = Number(rows[0]?.n ?? 0);
      console.log(n === 0 ? 'database is empty' : `database has ${n} user table(s)`);
      return n === 0 ? 0 : 5;
    }
    if (cmd === 'check-min') {
      const artifact = JSON.parse(fs.readFileSync(arg(argv, '--artifact')!, 'utf8')) as { minimumChanges?: Record<string, string> };
      const missing = await missingForApp(db, artifact.minimumChanges ?? {});
      if (missing.length > 0) {
        console.error(`database is behind: ${missing.join('; ')}`);
        return 3;
      }
      console.log('database has what this app needs');
      return 0;
    }
    if (cmd === 'verify') {
      const changed = changedApplied(steps, await readApplied(db, 'change'));
      if (changed.length > 0) {
        console.error(`applied steps were edited: ${changed.join(', ')}`);
        return 4;
      }
      console.log('applied step checksums match');
      return 0;
    }
    throw new Error(`unknown command ${cmd}`);
  } finally {
    await db.close();
  }
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  runDbCli(process.argv.slice(2)).then((code) => process.exit(code), (error: Error) => {
    console.error(`appendo-db: ${error.message.replace(/password=[^;]*/gi, 'password=***')}`);
    process.exit(1);
  });
}
