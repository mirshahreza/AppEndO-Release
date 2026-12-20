import type { HarvestDialect } from './dbEnrichmentHarvestSql';

/**
 * #112 Phase 6 — read-only queries over the data source's own query log. Each returns rows with
 * `query_text`, `executions`, `avg_ms` and `last_run` (null where the log keeps no time).
 * `maxQueries` and `windowDays` are validated integers from the settings, never user text.
 * The log is read past `maxQueries` (RAW_ROWS_PER_QUERY times as many rows): catalog and tool
 * queries, dropped afterwards, can fill the most executed rows of a busy server.
 */

export const RAW_ROWS_PER_QUERY = 5;
const MAX_RAW_ROWS = 25_000;

export type QueryLogSource = 'query_store' | 'plan_cache' | 'pg_stat_statements' | 'performance_schema';

export type QueryLogPlan = {
  source: QueryLogSource;
  sql: string;
};

const whole = (value: number, min: number, max: number): number => (
  Math.min(max, Math.max(min, Math.trunc(Number.isFinite(value) ? value : min)))
);

/** SQL Server: is Query Store on for the current database (READ_ONLY still has the history)? */
export const SQL_SERVER_QUERY_STORE_STATE_SQL = 'SELECT actual_state_desc AS state FROM sys.database_query_store_options';

export const buildQueryLogPlans = (
  dialect: HarvestDialect,
  limits: { maxQueries: number; windowDays: number },
): QueryLogPlan[] => {
  const top = whole(limits.maxQueries * RAW_ROWS_PER_QUERY, 1, MAX_RAW_ROWS);
  const days = whole(limits.windowDays, 1, 365);
  switch (dialect) {
    case 'SQL Server':
      return [
        {
          source: 'query_store',
          // Grouped by text id: nvarchar(max) cannot be grouped on directly.
          sql: `WITH stats AS (
  SELECT q.query_text_id,
         SUM(rs.count_executions) AS executions,
         SUM(rs.avg_duration * rs.count_executions) / NULLIF(SUM(rs.count_executions), 0) / 1000.0 AS avg_ms,
         MAX(rs.last_execution_time) AS last_run
  FROM sys.query_store_query q
  JOIN sys.query_store_plan p ON p.query_id = q.query_id
  JOIN sys.query_store_runtime_stats rs ON rs.plan_id = p.plan_id
  WHERE rs.last_execution_time >= DATEADD(day, -${days}, SYSUTCDATETIME()) AND q.is_internal_query = 0
  GROUP BY q.query_text_id
)
SELECT TOP (${top}) qt.query_sql_text AS query_text, s.executions, s.avg_ms, s.last_run
FROM stats s
JOIN sys.query_store_query_text qt ON qt.query_text_id = s.query_text_id
ORDER BY s.executions DESC`,
        },
        {
          source: 'plan_cache',
          sql: `WITH stats AS (
  SELECT qs.query_hash,
         SUM(qs.execution_count) AS executions,
         SUM(qs.total_elapsed_time) / NULLIF(SUM(qs.execution_count), 0) / 1000.0 AS avg_ms,
         MAX(qs.last_execution_time) AS last_run,
         MAX(SUBSTRING(st.text, (qs.statement_start_offset / 2) + 1,
           ((CASE qs.statement_end_offset WHEN -1 THEN DATALENGTH(st.text) ELSE qs.statement_end_offset END
             - qs.statement_start_offset) / 2) + 1)) AS query_text
  FROM sys.dm_exec_query_stats qs
  CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st
  WHERE st.dbid = DB_ID() AND qs.last_execution_time >= DATEADD(day, -${days}, GETDATE())
  GROUP BY qs.query_hash
)
SELECT TOP (${top}) query_text, executions, avg_ms, last_run FROM stats ORDER BY executions DESC`,
        },
      ];
    case 'PostgreSQL':
      // pg_stat_statements keeps no last-run time, so the window does not apply. PostgreSQL 13+
      // names the column mean_exec_time, older versions mean_time.
      return [
        {
          source: 'pg_stat_statements',
          sql: `SELECT query AS query_text, calls AS executions, mean_exec_time AS avg_ms, NULL AS last_run
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
ORDER BY calls DESC
LIMIT ${top}`,
        },
        {
          source: 'pg_stat_statements',
          sql: `SELECT query AS query_text, calls AS executions, mean_time AS avg_ms, NULL AS last_run
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
ORDER BY calls DESC
LIMIT ${top}`,
        },
      ];
    case 'MySQL':
      // Timer columns are picoseconds.
      return [
        {
          source: 'performance_schema',
          sql: `SELECT DIGEST_TEXT AS query_text, COUNT_STAR AS executions, AVG_TIMER_WAIT / 1000000000 AS avg_ms, LAST_SEEN AS last_run
FROM performance_schema.events_statements_summary_by_digest
WHERE SCHEMA_NAME = DATABASE() AND DIGEST_TEXT IS NOT NULL AND LAST_SEEN >= NOW() - INTERVAL ${days} DAY
ORDER BY COUNT_STAR DESC
LIMIT ${top}`,
        },
      ];
    default:
      return [];
  }
};

/** The database says the log is not there: an extension or table that does not exist. */
export const LOG_MISSING_ERROR = /pg_stat_statements|does not exist|doesn't exist|invalid object name|unknown table/i;
