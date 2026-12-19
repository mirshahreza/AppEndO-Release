/**
 * Every database connection AppEndO opens carries a name, so a leftover session in
 * `sys.dm_exec_sessions` (SQL Server `program_name`) or `pg_stat_activity`
 * (`application_name`) shows which instance, product and role it belongs to.
 *
 * Shape: `appendo:<instance>:<role>`, for example `appendo:private-vertical-feat-x:dev`.
 * - instance: `APPENDO_INSTANCE` (set by `appendo dev` and by the server slot units), else `appendo`.
 * - role: `APPENDO_CONNECTION_ROLE`, else `script` for one-off scripts, `app` in production, `dev` otherwise.
 * `appendo gc` lists sessions by this prefix.
 */
export const APPENDO_CONNECTION_PREFIX = 'appendo:';

/** SQL Server `program_name` is nvarchar(128); Postgres `application_name` is 63 bytes. */
const MAX_NAME_LENGTH = 63;

const cleanPart = (value: string): string => value.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');

export type ConnectionNameEnv = Partial<Record<string, string | undefined>>;

export function resolveConnectionRole(env: ConnectionNameEnv = process.env, argv: readonly string[] = process.argv): string {
  const explicit = cleanPart(env.APPENDO_CONNECTION_ROLE ?? '');
  if (explicit) return explicit;
  const entry = (argv[1] ?? '').replace(/\\/g, '/');
  if (/(^|\/)scripts\//.test(entry) && !/(^|\/)scripts\/(dev|restart-dev)/.test(entry)) return 'script';
  return env.NODE_ENV === 'production' || env.APPENDO_DEPLOY_COPY_ONLY === '1' ? 'app' : 'dev';
}

export function appendoConnectionName(
  role?: string,
  env: ConnectionNameEnv = process.env,
  argv: readonly string[] = process.argv,
): string {
  const instance = cleanPart(env.APPENDO_INSTANCE ?? '') || 'appendo';
  const resolvedRole = cleanPart(role ?? '') || resolveConnectionRole(env, argv);
  const name = `${APPENDO_CONNECTION_PREFIX}${instance}:${resolvedRole}`;
  return name.length > MAX_NAME_LENGTH ? name.slice(0, MAX_NAME_LENGTH) : name;
}

export type ParsedConnectionName = { instance: string; role: string };

export function parseAppendoConnectionName(name: string | null | undefined): ParsedConnectionName | null {
  if (!name || !name.startsWith(APPENDO_CONNECTION_PREFIX)) return null;
  const rest = name.slice(APPENDO_CONNECTION_PREFIX.length);
  const cut = rest.lastIndexOf(':');
  if (cut <= 0) return { instance: rest, role: '' };
  return { instance: rest.slice(0, cut), role: rest.slice(cut + 1) };
}
