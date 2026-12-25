import {
  hasSqlWord,
  isSqlTokenDialect,
  readOnlyTokensProblem,
  singleSqlStatement,
  type ReadOnlySqlToken,
  type SqlTokenDialect,
} from './readOnlySql';

const EXECUTE_DATA_SOURCE_QUERY_MAX_ROWS = 200;
const EXECUTE_DATA_SOURCE_QUERY_MAX_BYTES = 512_000;

/** Whitespace and comments before the first word. Only the front is cut: the rest stays as written. */
const LEADING_SQL_COMMENTS = /^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/;

/** Inner statement after a leading EXPLAIN / EXPLAIN ANALYZE prefix, or null. */
export const unwrapLeadingExplainSql = (sql: string): string | null => {
  const match = sql.replace(LEADING_SQL_COMMENTS, '').match(/^explain\s+(?:analyze\s+)?([\s\S]+)$/i);
  if (!match) {
    return null;
  }
  const inner = match[1].replace(/;\s*$/, '').trim();
  return inner.length > 0 ? inner : null;
};

/** True when a SQL Server result looks like SET SHOWPLAN_ALL / XML output, not query rows. */
export const sqlServerRowsLookLikeShowPlan = (rows: Record<string, unknown>[]): boolean => {
  const first = rows[0];
  if (!first) {
    return true;
  }
  const keys = Object.keys(first).map((key) => key.toLowerCase());
  return keys.includes('stmttext')
    || keys.includes('physicalop')
    || keys.some((key) => key.includes('showplan'));
};

/** DDL and permission statements: never allowed through this endpoint, in any mode. */
const FORBIDDEN_WORDS_IN_ANY_MODE = new Set([
  'DROP', 'ALTER', 'TRUNCATE', 'CREATE', 'REPLACE', 'GRANT', 'REVOKE', 'ATTACH', 'DETACH',
]);

/** Reserved words of SQL Server; elsewhere they may be column names. */
const FORBIDDEN_SQL_SERVER_WORDS = new Set(['BACKUP', 'RESTORE', 'KILL', 'DENY', 'RECONFIGURE', 'SHUTDOWN']);

const WRITE_STATEMENT_STARTS = new Set([
  'WITH', 'CALL', 'EXEC', 'EXECUTE', 'EXPLAIN', 'INSERT', 'UPDATE', 'DELETE', 'MERGE',
]);

/** SQLite PRAGMAs that only report. Most others change the file or the connection. */
const READ_ONLY_PRAGMAS = new Set([
  'TABLE_INFO', 'TABLE_XINFO', 'TABLE_LIST', 'INDEX_LIST', 'INDEX_INFO', 'INDEX_XINFO', 'FOREIGN_KEY_LIST',
  'FOREIGN_KEY_CHECK', 'DATABASE_LIST', 'COLLATION_LIST', 'FUNCTION_LIST', 'COMPILE_OPTIONS',
  'INTEGRITY_CHECK', 'QUICK_CHECK',
]);

/** Settings a PRAGMA reports when it has no argument and changes when it has one. */
const READ_ONLY_PRAGMAS_WITHOUT_ARGUMENT = new Set([
  'USER_VERSION', 'SCHEMA_VERSION', 'ENCODING', 'PAGE_COUNT', 'PAGE_SIZE', 'JOURNAL_MODE', 'FOREIGN_KEYS',
]);

const isReadOnlyPragma = (tokens: readonly ReadOnlySqlToken[]): boolean => {
  // PRAGMA name | PRAGMA schema.name, then an optional (argument).
  const nameIndex = tokens[2]?.value === '.' ? 3 : 1;
  const name = tokens[nameIndex];
  if (name?.kind !== 'word') return false;
  const next = tokens[nameIndex + 1];
  if (!next) return READ_ONLY_PRAGMAS.has(name.value) || READ_ONLY_PRAGMAS_WITHOUT_ARGUMENT.has(name.value);
  return next.value === '(' && READ_ONLY_PRAGMAS.has(name.value);
};

const EXPLAIN_OPTION_WORDS = new Set(['ANALYZE', 'VERBOSE', 'EXTENDED', 'PARTITIONS', 'QUERY', 'PLAN', 'FOR']);

/** The tokens after EXPLAIN and its options, and whether the database would run the statement. */
const splitExplain = (tokens: readonly ReadOnlySqlToken[]): { inner: ReadOnlySqlToken[]; runs: boolean } => {
  let index = 1;
  if (tokens[index]?.value === '(') {
    while (index < tokens.length && !(tokens[index].value === ')' && tokens[index].depth === 0)) index += 1;
    index += 1;
  }
  while (tokens[index]?.kind === 'word') {
    if (EXPLAIN_OPTION_WORDS.has(tokens[index].value)) index += 1;
    else if (tokens[index].value === 'FORMAT' && tokens[index + 1]?.value === '=') index += 3;
    else break;
  }
  return {
    inner: tokens.slice(index),
    runs: tokens.slice(0, index).some((token) => token.value === 'ANALYZE'),
  };
};

/** Null when the statement only reads, else the reason. */
const readStatementProblem = (
  tokens: readonly ReadOnlySqlToken[],
  dialect: SqlTokenDialect,
): string | null => {
  const start = tokens[0].kind === 'word' ? tokens[0].value : '';
  if (start === 'EXPLAIN') return readOnlyTokensProblem(splitExplain(tokens).inner, dialect);
  if (start === 'PRAGMA') {
    return dialect === 'SQLite' && isReadOnlyPragma(tokens) ? null : 'This PRAGMA is not allowed.';
  }
  if (start === 'CALL' || start === 'EXEC' || start === 'EXECUTE') {
    return 'Running a procedure can change data and needs write mode.';
  }
  return readOnlyTokensProblem(tokens, dialect);
};

export type ExecuteDataSourceSqlCheck =
  /** read: one SELECT; plan: only the query plan or a PRAGMA report; write: may change data. */
  | { ok: true; mode: 'read' | 'plan' | 'write' }
  | { ok: false; reason: string };

/** The rule of the SQL Console and the schema explorer. `dataSourceType` decides how the SQL is read. */
export const validateExecuteDataSourceSql = (
  sql: string,
  dataSourceType: string,
  options?: { allowWrite?: boolean },
): ExecuteDataSourceSqlCheck => {
  if (!isSqlTokenDialect(dataSourceType)) {
    return { ok: false, reason: `SQL cannot run on this data source type: ${dataSourceType}.` };
  }
  const statement = singleSqlStatement(sql, dataSourceType);
  if (!statement.ok) return statement;
  const { tokens } = statement;

  if (
    hasSqlWord(tokens, FORBIDDEN_WORDS_IN_ANY_MODE)
    || (dataSourceType === 'SQL Server' && hasSqlWord(tokens, FORBIDDEN_SQL_SERVER_WORDS))
  ) {
    return { ok: false, reason: 'Schema-changing (DDL) statements are not allowed.' };
  }

  const readProblem = readStatementProblem(tokens, dataSourceType);
  if (!readProblem) {
    const reportsOnly = tokens[0].value === 'PRAGMA'
      || (tokens[0].value === 'EXPLAIN' && !splitExplain(tokens).runs);
    return { ok: true, mode: reportsOnly ? 'plan' : 'read' };
  }
  if (!options?.allowWrite) return { ok: false, reason: readProblem };

  // SELECT … INTO and SELECT … FOR UPDATE stay possible in write mode.
  const start = tokens[0].kind === 'word' ? tokens[0].value : '';
  if (start !== 'SELECT' && !WRITE_STATEMENT_STARTS.has(start)) {
    return {
      ok: false,
      reason: 'Query must start with SELECT, WITH, CALL, EXEC, EXPLAIN, INSERT, UPDATE, DELETE, or MERGE.',
    };
  }
  return { ok: true, mode: 'write' };
};

export const truncateDataSourceQueryResult = (
  rows: unknown[],
): { rows: unknown[]; truncated: boolean } => {
  const limited = rows.slice(0, EXECUTE_DATA_SOURCE_QUERY_MAX_ROWS);
  let serialized = JSON.stringify(limited);
  let truncated = limited.length < rows.length;

  while (serialized.length > EXECUTE_DATA_SOURCE_QUERY_MAX_BYTES && limited.length > 1) {
    limited.pop();
    serialized = JSON.stringify(limited);
    truncated = true;
  }

  return { rows: limited, truncated };
};
