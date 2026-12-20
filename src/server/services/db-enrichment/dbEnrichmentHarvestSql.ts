/**
 * #112 — read-only catalog queries the harvest runs once per data source (not once per object):
 * module definitions, triggers, approximate row counts and comments already in the database.
 * Every query only reads system catalogs; nothing is ever written to the customer database.
 * A builder returns null when the dialect has no such catalog.
 */

export type HarvestDialect = 'SQL Server' | 'PostgreSQL' | 'MySQL' | 'SQLite';

const DIALECTS: readonly string[] = ['SQL Server', 'PostgreSQL', 'MySQL', 'SQLite'];

export const toHarvestDialect = (sourceType: string): HarvestDialect | null => (
  DIALECTS.includes(sourceType.trim()) ? sourceType.trim() as HarvestDialect : null
);

/** Rows: object_name, object_kind (VIEW | PROCEDURE | FUNCTION | TRIGGER), definition. */
export const buildDefinitionsSql = (dialect: HarvestDialect): string | null => {
  switch (dialect) {
    case 'SQL Server':
      return `SELECT o.name AS object_name,
                     CASE WHEN o.type = 'V' THEN 'VIEW'
                          WHEN o.type = 'P' THEN 'PROCEDURE'
                          WHEN o.type = 'TR' THEN 'TRIGGER'
                          ELSE 'FUNCTION' END AS object_kind,
                     m.definition AS definition
              FROM sys.sql_modules m
              INNER JOIN sys.objects o ON o.object_id = m.object_id
              WHERE o.is_ms_shipped = 0 AND o.type IN ('V', 'P', 'FN', 'FS', 'IF', 'TF', 'TR')`;
    case 'PostgreSQL':
      return `SELECT c.relname AS object_name, 'VIEW' AS object_kind, pg_get_viewdef(c.oid, true) AS definition
              FROM pg_class c
              INNER JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm')
              UNION ALL
              SELECT p.proname AS object_name,
                     CASE WHEN p.prokind = 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END AS object_kind,
                     pg_get_functiondef(p.oid) AS definition
              FROM pg_proc p
              INNER JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')`;
    case 'MySQL':
      return `SELECT TABLE_NAME AS object_name, 'VIEW' AS object_kind, VIEW_DEFINITION AS definition
              FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE()
              UNION ALL
              SELECT ROUTINE_NAME AS object_name, ROUTINE_TYPE AS object_kind, ROUTINE_DEFINITION AS definition
              FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()`;
    case 'SQLite':
      return `SELECT name AS object_name, 'VIEW' AS object_kind, sql AS definition FROM sqlite_master WHERE type = 'view'`;
    default:
      return null;
  }
};

/** Rows: trigger_name, table_name, definition. */
export const buildTriggersSql = (dialect: HarvestDialect): string | null => {
  switch (dialect) {
    case 'SQL Server':
      return `SELECT t.name AS trigger_name, OBJECT_NAME(t.parent_id) AS table_name, m.definition AS definition
              FROM sys.triggers t
              LEFT JOIN sys.sql_modules m ON m.object_id = t.object_id
              WHERE t.parent_class = 1 AND t.is_ms_shipped = 0`;
    case 'PostgreSQL':
      return `SELECT t.tgname AS trigger_name, c.relname AS table_name, pg_get_triggerdef(t.oid, true) AS definition
              FROM pg_trigger t
              INNER JOIN pg_class c ON c.oid = t.tgrelid
              INNER JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND NOT t.tgisinternal`;
    case 'MySQL':
      return `SELECT TRIGGER_NAME AS trigger_name, EVENT_OBJECT_TABLE AS table_name,
                     CONCAT(ACTION_TIMING, ' ', EVENT_MANIPULATION, ' ', ACTION_STATEMENT) AS definition
              FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()`;
    case 'SQLite':
      return `SELECT name AS trigger_name, tbl_name AS table_name, sql AS definition FROM sqlite_master WHERE type = 'trigger'`;
    default:
      return null;
  }
};

/** Rows: object_name, row_count. Catalog estimates, not COUNT(*): a large table is never scanned. */
export const buildRowCountsSql = (dialect: HarvestDialect): string | null => {
  switch (dialect) {
    case 'SQL Server':
      return `SELECT t.name AS object_name, SUM(p.rows) AS row_count
              FROM sys.tables t
              INNER JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
              GROUP BY t.name`;
    case 'PostgreSQL':
      return `SELECT c.relname AS object_name, GREATEST(c.reltuples, 0)::bigint AS row_count
              FROM pg_class c
              INNER JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`;
    case 'MySQL':
      return `SELECT TABLE_NAME AS object_name, TABLE_ROWS AS row_count
              FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`;
    default:
      return null;
  }
};

/** Rows: object_name, column_name (null for the object itself), comment. */
export const buildCommentsSql = (dialect: HarvestDialect): string | null => {
  switch (dialect) {
    case 'SQL Server':
      return `SELECT o.name AS object_name, c.name AS column_name, CAST(ep.value AS nvarchar(4000)) AS comment
              FROM sys.extended_properties ep
              INNER JOIN sys.objects o ON o.object_id = ep.major_id
              LEFT JOIN sys.columns c ON c.object_id = ep.major_id AND c.column_id = ep.minor_id AND ep.minor_id > 0
              WHERE ep.class = 1 AND ep.name = 'MS_Description' AND o.is_ms_shipped = 0`;
    case 'PostgreSQL':
      return `SELECT c.relname AS object_name, a.attname AS column_name, d.description AS comment
              FROM pg_description d
              INNER JOIN pg_class c ON c.oid = d.objoid
              INNER JOIN pg_namespace n ON n.oid = c.relnamespace
              LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.objsubid AND d.objsubid > 0
              WHERE n.nspname = 'public'`;
    case 'MySQL':
      return `SELECT TABLE_NAME AS object_name, NULL AS column_name, TABLE_COMMENT AS comment
              FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_COMMENT <> ''
              UNION ALL
              SELECT TABLE_NAME AS object_name, COLUMN_NAME AS column_name, COLUMN_COMMENT AS comment
              FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_COMMENT <> ''`;
    default:
      return null;
  }
};

const IDENTIFIER_QUOTES: Record<HarvestDialect, [string, string]> = {
  'SQL Server': ['[', ']'],
  PostgreSQL: ['"', '"'],
  MySQL: ['`', '`'],
  SQLite: ['"', '"'],
};

/** Quotes an identifier for the dialect; returns null for a name that cannot be quoted safely. */
export const quoteIdentifier = (dialect: HarvestDialect, name: string): string | null => {
  const [open, close] = IDENTIFIER_QUOTES[dialect];
  if (!name || name.length > 128 || name.includes(close) || /[\u0000-\u001f]/.test(name)) return null;
  return `${open}${name}${close}`;
};

/** Types whose values cannot be compared, grouped or measured as text in every dialect. */
const NON_COMPARABLE_TYPE = /text|ntext|image|xml|blob|binary|bytea|geography|geometry|json|sql_variant|hierarchyid|clob|vector/i;
const STRING_TYPE = /char|text|string|clob|uuid|uniqueidentifier/i;

export const isComparableType = (dataType: string): boolean => !NON_COMPARABLE_TYPE.test(dataType);
export const isStringType = (dataType: string): boolean => STRING_TYPE.test(dataType) && !/text|ntext|clob/i.test(dataType);

const lengthExpression = (dialect: HarvestDialect, column: string): string => {
  switch (dialect) {
    case 'SQL Server': return `LEN(${column})`;
    case 'PostgreSQL': return `LENGTH(CAST(${column} AS text))`;
    case 'MySQL': return `CHAR_LENGTH(${column})`;
    default: return `LENGTH(${column})`;
  }
};

const sampleFrom = (dialect: HarvestDialect, table: string, rows: number): string => (
  dialect === 'SQL Server'
    ? `(SELECT TOP (${rows}) * FROM ${table}) s`
    : `(SELECT * FROM ${table} LIMIT ${rows}) s`
);

export type ProfileColumn = { name: string; dataType: string };

/**
 * One statistics query over a bounded sample of a table: row count of the sample, and per column
 * the non-null count, distinct count (comparable types) and min/max text length (string types).
 * Aliases are positional (nn_0, d_0, mn_0, mx_0) so column names never need escaping in aliases.
 */
export const buildProfileStatsSql = (
  dialect: HarvestDialect,
  tableName: string,
  columns: ProfileColumn[],
  sampleRows: number,
): { sql: string; columns: Array<ProfileColumn & { index: number; distinct: boolean; length: boolean }> } | null => {
  const table = quoteIdentifier(dialect, tableName);
  if (!table) return null;
  const parts = ['COUNT(*) AS rows_sampled'];
  const planned: Array<ProfileColumn & { index: number; distinct: boolean; length: boolean }> = [];
  columns.forEach((column, index) => {
    const quoted = quoteIdentifier(dialect, column.name);
    if (!quoted) return;
    const distinct = isComparableType(column.dataType);
    const length = isStringType(column.dataType);
    parts.push(`COUNT(${quoted}) AS nn_${index}`);
    if (distinct) parts.push(`COUNT(DISTINCT ${quoted}) AS d_${index}`);
    if (length) {
      parts.push(`MIN(${lengthExpression(dialect, quoted)}) AS mn_${index}`);
      parts.push(`MAX(${lengthExpression(dialect, quoted)}) AS mx_${index}`);
    }
    planned.push({ ...column, index, distinct, length });
  });
  if (planned.length === 0) return null;
  return { sql: `SELECT ${parts.join(', ')} FROM ${sampleFrom(dialect, table, sampleRows)}`, columns: planned };
};

/** A few rows of the given columns, for local pattern detection (email, mobile, dates…). */
export const buildSampleRowsSql = (
  dialect: HarvestDialect,
  tableName: string,
  columnNames: string[],
  rows: number,
): string | null => {
  const table = quoteIdentifier(dialect, tableName);
  const quoted = columnNames.map((name) => quoteIdentifier(dialect, name));
  if (!table || quoted.length === 0 || quoted.some((name) => !name)) return null;
  return dialect === 'SQL Server'
    ? `SELECT TOP (${rows}) ${quoted.join(', ')} FROM ${table}`
    : `SELECT ${quoted.join(', ')} FROM ${table} LIMIT ${rows}`;
};

/** Most frequent values of one column within the sample, with their counts. */
export const buildTopValuesSql = (
  dialect: HarvestDialect,
  tableName: string,
  columnName: string,
  sampleRows: number,
  limit: number,
): string | null => {
  const table = quoteIdentifier(dialect, tableName);
  const column = quoteIdentifier(dialect, columnName);
  if (!table || !column) return null;
  const from = sampleFrom(dialect, table, sampleRows);
  return dialect === 'SQL Server'
    ? `SELECT TOP (${limit}) ${column} AS value, COUNT(*) AS frequency FROM ${from} WHERE ${column} IS NOT NULL GROUP BY ${column} ORDER BY COUNT(*) DESC`
    : `SELECT ${column} AS value, COUNT(*) AS frequency FROM ${from} WHERE ${column} IS NOT NULL GROUP BY ${column} ORDER BY COUNT(*) DESC LIMIT ${limit}`;
};

/**
 * #112 Phase 2 — inclusion probe: of up to `distinctValues` distinct non-null values of the source
 * column, how many are missing from the target key. Rows: checked, missing.
 */
export const buildInclusionProbeSql = (
  dialect: HarvestDialect,
  edge: { fromTable: string; fromColumn: string; toTable: string; toColumn: string },
  distinctValues: number,
): string | null => {
  const fromTable = quoteIdentifier(dialect, edge.fromTable);
  const fromColumn = quoteIdentifier(dialect, edge.fromColumn);
  const toTable = quoteIdentifier(dialect, edge.toTable);
  const toColumn = quoteIdentifier(dialect, edge.toColumn);
  if (!fromTable || !fromColumn || !toTable || !toColumn) return null;
  const limit = Math.max(1, Math.floor(distinctValues));
  const source = dialect === 'SQL Server'
    ? `(SELECT DISTINCT TOP (${limit}) ${fromColumn} AS v FROM ${fromTable} WHERE ${fromColumn} IS NOT NULL) s`
    : `(SELECT DISTINCT ${fromColumn} AS v FROM ${fromTable} WHERE ${fromColumn} IS NOT NULL LIMIT ${limit}) s`;
  return `SELECT COUNT(*) AS checked, SUM(CASE WHEN t.${toColumn} IS NULL THEN 1 ELSE 0 END) AS missing FROM ${source} LEFT JOIN ${toTable} t ON t.${toColumn} = s.v`;
};

/** #112 Phase 2 — reads one row of a view to check it runs. The row is not kept or sent anywhere. */
export const buildOneRowProbeSql = (dialect: HarvestDialect, objectName: string): string | null => {
  const object = quoteIdentifier(dialect, objectName);
  if (!object) return null;
  return dialect === 'SQL Server' ? `SELECT TOP (1) * FROM ${object}` : `SELECT * FROM ${object} LIMIT 1`;
};
