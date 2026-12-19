import { createHash } from 'node:crypto';
import {
  createEdgeDbQueryExecutor,
  dropEdgeDbConnectionsForSourceId,
  type StoredDataSource as RouterDataSource,
} from '../../../core/database/EdgeDbRouter';
import type { StoredDataSource } from '../../db/dataSourcesStore';
import { getAiSettings } from '../../db/aiSettingsStore';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../shared/api/contracts/ai/constants';
import type { DataSourceReadOnlyAccess } from '../../domain/data-sources/readOnlyAccess';
import type { ReadOnlySqlDialect } from '../ai/mcp/builtin/readOnlySql';

/**
 * #31 decision 15 — the read-only connection of `query_readonly`: the data source's address with
 * its separate read-only login, a statement timeout, and never Windows integrated auth. Pools are
 * keyed by a fingerprint of the login and timeout, so a changed login or timeout opens a new pool
 * and the old one is closed.
 */

export type ReadOnlyQueryRows = Record<string, unknown>[];

/** Runs one statement on a read-only connection source (injected in tests). */
export type ReadOnlyQueryRunner = (
  connection: RouterDataSource,
  sql: string,
  params: unknown[],
) => Promise<ReadOnlyQueryRows>;

export type QueryReadonlyLimits = {
  timeoutMs: number;
  maxRows: number;
};

/** AI settings → agent: timeout and row limit of `query_readonly`. */
export const readQueryReadonlyLimits = (settingsPath: string): QueryReadonlyLimits => {
  let agent: Partial<typeof DEFAULT_AI_AGENT_SETTINGS> = {};
  try {
    agent = getAiSettings(settingsPath).agent;
  } catch {
    agent = {};
  }
  const timeoutSeconds = agent.queryReadonlyTimeoutSeconds ?? DEFAULT_AI_AGENT_SETTINGS.queryReadonlyTimeoutSeconds ?? 30;
  const maxRows = agent.queryReadonlyMaxRows ?? DEFAULT_AI_AGENT_SETTINGS.queryReadonlyMaxRows ?? 500;
  return { timeoutMs: timeoutSeconds * 1000, maxRows };
};

const READ_ONLY_ID_MARKER = '::read-only::';

export const isReadOnlyConnectionSource = (connection: RouterDataSource): boolean => (
  connection.id.includes(READ_ONLY_ID_MARKER) && connection.sqlLoginOnly === true
);

export const buildReadOnlyConnectionSource = (
  source: StoredDataSource,
  access: DataSourceReadOnlyAccess,
  timeoutMs: number,
): RouterDataSource => {
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([
      source.type,
      source.host,
      source.port,
      source.database ?? '',
      access.username,
      access.password,
      timeoutMs,
    ]))
    .digest('hex')
    .slice(0, 16);
  return {
    id: `${source.id}${READ_ONLY_ID_MARKER}${fingerprint}`,
    name: `${source.name} (read-only)`,
    type: source.type,
    host: source.host,
    port: source.port,
    database: source.database,
    username: access.username,
    password: access.password,
    encrypt: source.encrypt,
    trustServerCertificate: source.trustServerCertificate,
    pooling: true,
    status: 'connected',
    isDefault: false,
    created_at: source.created_at,
    updated_at: source.updated_at,
    requestTimeoutMs: timeoutMs,
    sqlLoginOnly: true,
  };
};

const activeConnectionIds = new Map<string, string>();

export const runOnReadOnlyConnection: ReadOnlyQueryRunner = async (connection, sql, params) => {
  if (!isReadOnlyConnectionSource(connection)) {
    throw new Error('query_readonly runs only on a read-only connection.');
  }
  const sourceId = connection.id.slice(0, connection.id.indexOf(READ_ONLY_ID_MARKER));
  const previous = activeConnectionIds.get(sourceId);
  if (previous && previous !== connection.id) {
    await dropEdgeDbConnectionsForSourceId(previous);
  }
  activeConnectionIds.set(sourceId, connection.id);

  const execute = createEdgeDbQueryExecutor({ getDataSources: () => [connection] });
  const result = await execute<Record<string, unknown>>(sql, params, { dataSourceId: connection.id });
  return Array.isArray(result.data) ? result.data : [];
};

export type ReadOnlyLoginCheck = {
  /** True when the login can change data or objects (or run procedures). */
  canWrite: boolean;
  /** What gives it write access, such as `db_owner` or `INSERT on schema dbo`. */
  writePermissions: string[];
  readableSchemas: string[];
  unreadableSchemas: string[];
};

type RunCheck = (sql: string, params?: unknown[]) => Promise<ReadOnlyQueryRows>;

const field = (row: Record<string, unknown> | undefined, name: string): unknown => {
  if (!row) return undefined;
  const key = Object.keys(row).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : row[key];
};

const truthy = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 't';

const checkSqlServer = async (run: RunCheck, schemas: string[]): Promise<ReadOnlyLoginCheck> => {
  const writePermissions: string[] = [];
  const [roles] = await run(
    "SELECT IS_SRVROLEMEMBER('sysadmin') AS is_sysadmin, IS_ROLEMEMBER('db_owner') AS is_db_owner, "
    + "IS_ROLEMEMBER('db_datawriter') AS is_db_datawriter, IS_ROLEMEMBER('db_ddladmin') AS is_db_ddladmin",
  );
  for (const role of ['sysadmin', 'db_owner', 'db_datawriter', 'db_ddladmin']) {
    if (truthy(field(roles, `is_${role}`))) writePermissions.push(role);
  }
  const databasePermissions = await run(
    "SELECT permission_name FROM fn_my_permissions(NULL, 'DATABASE') WHERE permission_name IN "
    + "('INSERT', 'UPDATE', 'DELETE', 'ALTER', 'CONTROL', 'EXECUTE', 'CREATE TABLE', 'CREATE VIEW', "
    + "'CREATE PROCEDURE', 'CREATE FUNCTION', 'CREATE SCHEMA', 'ALTER ANY SCHEMA', 'TAKE OWNERSHIP')",
  );
  for (const row of databasePermissions) {
    writePermissions.push(`${String(field(row, 'permission_name'))} on the database`);
  }

  const readableSchemas: string[] = [];
  const unreadableSchemas: string[] = [];
  for (const schema of schemas) {
    const [row] = await run(
      "SELECT HAS_PERMS_BY_NAME(?, 'SCHEMA', 'SELECT') AS can_select, "
      + "HAS_PERMS_BY_NAME(?, 'SCHEMA', 'INSERT') AS can_insert, "
      + "HAS_PERMS_BY_NAME(?, 'SCHEMA', 'UPDATE') AS can_update, "
      + "HAS_PERMS_BY_NAME(?, 'SCHEMA', 'DELETE') AS can_delete, "
      + "HAS_PERMS_BY_NAME(?, 'SCHEMA', 'ALTER') AS can_alter, "
      + "HAS_PERMS_BY_NAME(?, 'SCHEMA', 'EXECUTE') AS can_execute",
      Array.from({ length: 6 }, () => schema),
    );
    (truthy(field(row, 'can_select')) ? readableSchemas : unreadableSchemas).push(schema);
    for (const permission of ['insert', 'update', 'delete', 'alter', 'execute']) {
      if (truthy(field(row, `can_${permission}`))) {
        writePermissions.push(`${permission.toUpperCase()} on schema ${schema}`);
      }
    }
  }
  return { canWrite: writePermissions.length > 0, writePermissions: [...new Set(writePermissions)], readableSchemas, unreadableSchemas };
};

const checkPostgres = async (run: RunCheck, schemas: string[]): Promise<ReadOnlyLoginCheck> => {
  const writePermissions: string[] = [];
  const [role] = await run('SELECT rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user');
  if (truthy(field(role, 'rolsuper'))) writePermissions.push('superuser');
  if (truthy(field(role, 'rolcreaterole'))) writePermissions.push('CREATEROLE');
  if (truthy(field(role, 'rolcreatedb'))) writePermissions.push('CREATEDB');

  const readableSchemas: string[] = [];
  const unreadableSchemas: string[] = [];
  for (const schema of schemas) {
    const [row] = await run(
      "SELECT has_schema_privilege(n.oid, 'USAGE') AS can_use, has_schema_privilege(n.oid, 'CREATE') AS can_create, "
      + "COALESCE(bool_or(has_table_privilege(c.oid, 'SELECT')), false) AS can_select, "
      + "COALESCE(bool_or(has_table_privilege(c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')), false) AS can_write "
      + 'FROM pg_namespace n '
      + "LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relkind IN ('r', 'p', 'v', 'm', 'f') "
      + 'WHERE n.nspname = ? GROUP BY n.oid',
      [schema],
    );
    (truthy(field(row, 'can_use')) && truthy(field(row, 'can_select')) ? readableSchemas : unreadableSchemas).push(schema);
    if (truthy(field(row, 'can_create'))) writePermissions.push(`CREATE on schema ${schema}`);
    if (truthy(field(row, 'can_write'))) writePermissions.push(`INSERT, UPDATE, DELETE or TRUNCATE on a table in ${schema}`);
  }
  return { canWrite: writePermissions.length > 0, writePermissions, readableSchemas, unreadableSchemas };
};

const MYSQL_WRITE_PRIVILEGES = new Set([
  'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'DROP', 'ALTER', 'INDEX', 'CREATE VIEW', 'CREATE ROUTINE',
  'ALTER ROUTINE', 'EXECUTE', 'TRIGGER', 'EVENT', 'FILE', 'SUPER', 'GRANT OPTION', 'CREATE USER',
]);

const MYSQL_GRANTEE = "CONCAT('''', SUBSTRING_INDEX(CURRENT_USER(), '@', 1), '''@''', SUBSTRING_INDEX(CURRENT_USER(), '@', -1), '''')";

const checkMySql = async (run: RunCheck, schemas: string[]): Promise<ReadOnlyLoginCheck> => {
  const writePermissions: string[] = [];
  const globalRows = await run(`SELECT PRIVILEGE_TYPE FROM information_schema.USER_PRIVILEGES WHERE GRANTEE = ${MYSQL_GRANTEE}`);
  const globalPrivileges = new Set(globalRows.map((row) => String(field(row, 'PRIVILEGE_TYPE')).toUpperCase()));
  for (const privilege of globalPrivileges) {
    if (MYSQL_WRITE_PRIVILEGES.has(privilege)) writePermissions.push(`${privilege} on every database`);
  }
  const schemaRows = await run(`SELECT TABLE_SCHEMA, PRIVILEGE_TYPE FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE = ${MYSQL_GRANTEE}`);
  const selectable = new Set<string>();
  for (const row of schemaRows) {
    const schema = String(field(row, 'TABLE_SCHEMA'));
    const privilege = String(field(row, 'PRIVILEGE_TYPE')).toUpperCase();
    if (privilege === 'SELECT') selectable.add(schema.toLowerCase());
    if (MYSQL_WRITE_PRIVILEGES.has(privilege)) writePermissions.push(`${privilege} on ${schema}`);
  }
  const readableSchemas = schemas.filter((schema) => globalPrivileges.has('SELECT') || selectable.has(schema.toLowerCase()));
  const unreadableSchemas = schemas.filter((schema) => !readableSchemas.includes(schema));
  return { canWrite: writePermissions.length > 0, writePermissions, readableSchemas, unreadableSchemas };
};

const isOracleWritePrivilege = (privilege: string): boolean => {
  if (/^(SELECT|READ) ANY /.test(privilege)) return false;
  if (privilege === 'CREATE SESSION') return false;
  return / ANY /.test(` ${privilege} `) || /^(CREATE|DROP|ALTER) /.test(privilege) || privilege.startsWith('GRANT ');
};

const checkOracle = async (run: RunCheck, schemas: string[]): Promise<ReadOnlyLoginCheck> => {
  const writePermissions: string[] = [];
  const sessionPrivileges = await run('SELECT PRIVILEGE FROM SESSION_PRIVS');
  for (const row of sessionPrivileges) {
    const privilege = String(field(row, 'PRIVILEGE')).toUpperCase();
    if (privilege !== 'ALTER SESSION' && isOracleWritePrivilege(privilege)) writePermissions.push(privilege);
  }
  const [userRow] = await run('SELECT USER AS CURRENT_LOGIN FROM DUAL');
  const login = String(field(userRow, 'CURRENT_LOGIN') ?? '').toUpperCase();

  const readableSchemas: string[] = [];
  const unreadableSchemas: string[] = [];
  for (const schema of schemas) {
    if (schema.toUpperCase() === login) writePermissions.push(`owns schema ${schema}`);
    const [readable] = await run(
      'SELECT (SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER = UPPER(?)) + (SELECT COUNT(*) FROM ALL_VIEWS WHERE OWNER = UPPER(?)) AS OBJECT_COUNT FROM DUAL',
      [schema, schema],
    );
    (Number(field(readable, 'OBJECT_COUNT') ?? 0) > 0 ? readableSchemas : unreadableSchemas).push(schema);
    const granted = await run(
      "SELECT DISTINCT PRIVILEGE FROM USER_TAB_PRIVS WHERE OWNER = UPPER(?) AND PRIVILEGE IN ('INSERT', 'UPDATE', 'DELETE', 'ALTER', 'EXECUTE')",
      [schema],
    );
    for (const row of granted) writePermissions.push(`${String(field(row, 'PRIVILEGE'))} on objects of ${schema}`);
  }
  return { canWrite: writePermissions.length > 0, writePermissions, readableSchemas, unreadableSchemas };
};

/**
 * Asks the database what the read-only login may do. Only permission queries run; nothing is
 * ever written.
 */
export const checkReadOnlyLogin = async (
  dialect: ReadOnlySqlDialect,
  run: RunCheck,
  schemas: string[],
): Promise<ReadOnlyLoginCheck> => {
  if (dialect === 'SQL Server') return checkSqlServer(run, schemas);
  if (dialect === 'PostgreSQL') return checkPostgres(run, schemas);
  if (dialect === 'MySQL') return checkMySql(run, schemas);
  return checkOracle(run, schemas);
};
