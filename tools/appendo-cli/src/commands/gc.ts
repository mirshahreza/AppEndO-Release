import path from 'node:path';
import { parseAppendoConnectionName } from '../../../../src/shared/appendo/connectionName';
import { readRegistry, registryPath, writeRegistry, type Registry } from '../instances';
import { CliError, flagString, isPidAlive, repoRoot, table, type Args } from '../util';

export type DbSession = {
  sessionId: number;
  programName: string;
  database: string | null;
  loginTime: Date;
  lastRequestEnd: Date | null;
};

export type Leftover = { kind: 'session' | 'registry'; id: string; owner: string; reason: string };

/** One-off scripts must finish within this time; their sessions after that count as leftovers. */
export const DEFAULT_SCRIPT_DEADLINE_MIN = 30;

/**
 * Which `appendo:*` sessions and registry rows are leftovers:
 * - a session whose instance is not running on this machine (no live registry entry),
 * - a `script` session older than the deadline,
 * - a registry entry whose process is gone.
 * Sessions of live instances are never listed.
 */
export function findLeftovers(input: {
  registry: Registry;
  sessions: readonly DbSession[];
  now: Date;
  scriptDeadlineMin?: number;
  alive?: (pid: number | null) => boolean;
}): Leftover[] {
  const alive = input.alive ?? isPidAlive;
  const deadlineMs = (input.scriptDeadlineMin ?? DEFAULT_SCRIPT_DEADLINE_MIN) * 60_000;
  const liveInstances = new Set(input.registry.instances.filter((e) => alive(e.pid)).map((e) => e.instance));
  const out: Leftover[] = [];
  for (const s of input.sessions) {
    const parsed = parseAppendoConnectionName(s.programName);
    if (!parsed) continue;
    const age = input.now.getTime() - s.loginTime.getTime();
    if (parsed.role === 'script' && age > deadlineMs) {
      out.push({ kind: 'session', id: String(s.sessionId), owner: s.programName, reason: `script session older than ${Math.round(deadlineMs / 60_000)} min` });
    } else if (parsed.role === 'dev' && !liveInstances.has(parsed.instance)) {
      out.push({ kind: 'session', id: String(s.sessionId), owner: s.programName, reason: 'instance is not running on this machine' });
    }
  }
  for (const e of input.registry.instances) {
    if (!alive(e.pid)) out.push({ kind: 'registry', id: String(e.slot), owner: e.instance, reason: 'process is gone' });
  }
  return out;
}

/** Only `KILL <integer>` is ever built here. */
export const killSessionSql = (sessionId: number): string => {
  if (!Number.isInteger(sessionId) || sessionId <= 50) throw new CliError(`Refusing to close session ${sessionId}.`);
  return `KILL ${sessionId}`;
};

async function withLocalSqlServer<T>(settingsPath: string, work: (query: (sql: string) => Promise<any[]>) => Promise<T>): Promise<T | null> {
  const { readControlPlaneDatabaseSettings } = await import('../../../../src/server/db/controlPlaneDatabase');
  const settings = readControlPlaneDatabaseSettings(settingsPath);
  if (settings.provider !== 'sqlserver') return null;
  const { assertChangeTargetIsNotLegacy } = await import('../../../../scripts/release-cut/numberedChanges');
  assertChangeTargetIsNotLegacy(settings.url);
  const { buildMssqlConfigFromControlPlaneUrl } = await import('../../../../src/server/db/mssqlControlPlaneConfig');
  const sql = (await import('mssql')).default;
  const config = buildMssqlConfigFromControlPlaneUrl(settings.url);
  config.options = { ...config.options, appName: 'appendo:gc:tool' };
  const pool = await new sql.ConnectionPool(config).connect();
  try {
    return await work(async (text) => (await pool.request().query(text)).recordset ?? []);
  } finally {
    await pool.close();
  }
}

/** `appendo gc [--yes] [--settings <file>] [--script-deadline-min N]`: list leftovers; close them only with --yes. */
export async function gcCommand(args: Args, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const file = registryPath(env);
  const registry = readRegistry(file);
  const settingsPath = flagString(args, 'settings') ?? env.APPENDO_SETTINGS_PATH ?? path.join(repoRoot(), 'settings.json');
  let sessions: DbSession[] = [];
  try {
    sessions = (await withLocalSqlServer(settingsPath, (q) => q(
      "SELECT session_id, program_name, DB_NAME(database_id) AS db, login_time, last_request_end_time FROM sys.dm_exec_sessions WHERE program_name LIKE 'appendo:%' AND session_id <> @@SPID",
    ))) ?.map((r: any) => ({
      sessionId: Number(r.session_id),
      programName: String(r.program_name),
      database: r.db ?? null,
      loginTime: new Date(r.login_time),
      lastRequestEnd: r.last_request_end_time ? new Date(r.last_request_end_time) : null,
    })) ?? [];
  } catch (error) {
    console.warn(`[appendo] Could not read database sessions: ${(error as Error).message.replace(/password=[^;]*/gi, 'password=***')}`);
  }
  const deadline = Number(flagString(args, 'script-deadline-min') ?? DEFAULT_SCRIPT_DEADLINE_MIN);
  const leftovers = findLeftovers({ registry, sessions, now: new Date(), scriptDeadlineMin: deadline });
  if (leftovers.length === 0) {
    console.log('No leftover scripts or connections.');
    return 0;
  }
  console.log(table(['kind', 'id', 'owner', 'reason'], leftovers.map((l) => [l.kind, l.id, l.owner, l.reason])));
  if (args.flags.yes !== true) {
    console.log('Nothing closed. Re-run with --yes to close these.');
    return 0;
  }
  const sessionIds = leftovers.filter((l) => l.kind === 'session').map((l) => Number(l.id));
  if (sessionIds.length > 0) {
    await withLocalSqlServer(settingsPath, async (q) => {
      for (const id of sessionIds) await q(killSessionSql(id));
    });
  }
  const goneSlots = new Set(leftovers.filter((l) => l.kind === 'registry').map((l) => Number(l.id)));
  writeRegistry(file, { ...registry, instances: registry.instances.filter((e) => !goneSlots.has(e.slot)) });
  console.log(`Closed ${sessionIds.length} session(s), removed ${goneSlots.size} registry row(s).`);
  return 0;
}
