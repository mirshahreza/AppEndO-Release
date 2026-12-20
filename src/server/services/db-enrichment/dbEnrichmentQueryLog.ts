import { createHash } from 'node:crypto';
import type { DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../server-function.service';
import type { QueryPattern } from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { HarvestDialect } from './dbEnrichmentHarvestSql';
import {
  LOG_MISSING_ERROR,
  SQL_SERVER_QUERY_STORE_STATE_SQL,
  buildQueryLogPlans,
  type QueryLogPlan,
} from './dbEnrichmentQueryLogSql';
import type { DbEnrichmentResourceTracker } from './dbEnrichmentResources';
import { scanDefinition } from './dbEnrichmentSqlScan';

/**
 * #112 Phase 6 — reads the most executed queries from the database's own log, replaces every
 * literal with `?`, merges queries that differ only in their literals and keeps those that use an
 * object of this database. Nothing is written to the customer database; the log is only read.
 */

type Row = Record<string, unknown>;

const MAX_STORED_TEXT = 8000;

const pick = (row: Row, key: string): unknown => row[key] ?? row[key.toUpperCase()] ?? row[key.toLowerCase()];

const toNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
};

const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
};

/** `(@P1 int,@P2 nvarchar(40))SELECT …`: the parameter list SQL Server puts before a parameterized query. */
const stripParameterPrefix = (sql: string): string => {
  const text = sql.trimStart();
  if (!text.startsWith('(@')) return text;
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(index + 1);
    }
  }
  return text;
};

/**
 * The shape of a query: comments removed, every string, number, date and parameter replaced by
 * `?`, lists of values collapsed to one `?`, spaces collapsed. No value of the customer's data
 * survives it. Exported for tests.
 */
export const normalizeQueryText = (sql: string): string => {
  let text = stripParameterPrefix(sql);
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '-' && next === '-') {
      while (index < text.length && text[index] !== '\n') index += 1;
      out += ' ';
      continue;
    }
    if (char === '/' && next === '*') {
      const end = text.indexOf('*/', index + 2);
      index = end < 0 ? text.length : end + 2;
      out += ' ';
      continue;
    }
    if (char === '\'') {
      // N'…', E'…', X'…' and B'…': the prefix letter goes with the literal.
      if (/[NnEeXxBb]$/.test(out) && !/[A-Za-z0-9_$#@]$/.test(out.slice(0, -1))) out = out.slice(0, -1);
      index += 1;
      while (index < text.length) {
        if (text[index] === '\'' && text[index + 1] === '\'') {
          index += 2;
          continue;
        }
        if (text[index] === '\'') break;
        index += 1;
      }
      index += 1;
      out += '?';
      continue;
    }
    out += char;
    index += 1;
  }
  text = out
    // PostgreSQL $1, SQL Server @p1 / @1 / @name (not @@globals).
    .replace(/\$\d+/g, '?')
    .replace(/(?<![@A-Za-z0-9_])@[A-Za-z0-9_]+/g, '?')
    // Hex and numbers that are not part of a name.
    .replace(/(?<![A-Za-z0-9_$#@.])0x[0-9A-Fa-f]+/g, '?')
    .replace(/(?<![A-Za-z0-9_$#@])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![A-Za-z0-9_$#@])/g, '?')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/;+$/, '')
    .trim();
  // IN (?, ?, ?) and VALUES (?, ?), (?, ?) say nothing beyond one value.
  text = text.replace(/\(\s*\?(?:\s*,\s*\?)+\s*\)/g, '(?)');
  text = text.replace(/(\(\?\))(?:\s*,\s*\(\?\))+/g, '$1');
  return text;
};

const WRITE_KIND = /\b(insert\s+into|update\s+\S+\s+set|delete\s+from|delete\s+\S+\s+from|merge\s)/i;

/** SELECT, INSERT, UPDATE, DELETE, MERGE or OTHER, from the first word (WITH is read past). Exported for tests. */
export const statementKindOf = (text: string): string => {
  const first = /^\s*\(?\s*([A-Za-z]+)/.exec(text)?.[1]?.toUpperCase() ?? '';
  if (first === 'WITH') {
    const write = WRITE_KIND.exec(text)?.[1]?.trim().split(/\s+/)[0]?.toUpperCase();
    return write ?? 'SELECT';
  }
  if (['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(first)) return first;
  return 'OTHER';
};

/** The log's own catalog reads, and this engine's, are not the application's queries. */
const SYSTEM_QUERY = /\b(sys|information_schema|pg_catalog|performance_schema|mysql)\s*\.|\bpg_stat_|\bsys\w*objects\b|\bsqlite_master\b/i;

export const hashQueryText = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

export type QueryLogRow = {
  text: string;
  executions: number;
  avgMs: number | null;
  lastRun: Date | null;
};

/**
 * Turns raw log rows into query shapes over this database's objects: normalized, merged, matched
 * to objects by name, most executed first. `objectNames` maps a lower-case name to the object name.
 * Exported for tests.
 */
export const buildQueryPatterns = (
  rows: QueryLogRow[],
  objectNames: Map<string, string>,
  source: string,
  maxQueries: number,
): QueryPattern[] => {
  const merged = new Map<string, QueryPattern & { weightedMs: number; timedExecutions: number }>();
  for (const row of rows) {
    if (!row.text || row.executions <= 0 || SYSTEM_QUERY.test(row.text)) continue;
    const queryText = normalizeQueryText(row.text).slice(0, MAX_STORED_TEXT);
    if (!queryText) continue;
    const queryHash = hashQueryText(queryText);
    const existing = merged.get(queryHash);
    if (existing) {
      existing.executions += row.executions;
      if (row.avgMs !== null) {
        existing.weightedMs += row.avgMs * row.executions;
        existing.timedExecutions += row.executions;
      }
      if (row.lastRun && (!existing.lastExecutedAt || row.lastRun > existing.lastExecutedAt)) existing.lastExecutedAt = row.lastRun;
      continue;
    }
    const scan = scanDefinition(queryText);
    const tables = new Map<string, string>();
    for (const name of [...scan.reads, ...scan.writes]) {
      const object = objectNames.get(name.toLowerCase());
      if (object) tables.set(object.toLowerCase(), object);
    }
    if (tables.size === 0) continue;
    const resolve = (name: string): string | null => objectNames.get(name.toLowerCase()) ?? null;
    const joins = scan.joins.flatMap((join) => {
      const leftTable = resolve(join.leftTable);
      const rightTable = resolve(join.rightTable);
      return leftTable && rightTable ? [{ ...join, leftTable, rightTable }] : [];
    });
    merged.set(queryHash, {
      queryHash,
      queryText,
      statementKind: statementKindOf(queryText),
      executions: row.executions,
      avgDurationMs: null,
      lastExecutedAt: row.lastRun,
      tables: [...tables.values()],
      joins,
      logSource: source,
      weightedMs: row.avgMs !== null ? row.avgMs * row.executions : 0,
      timedExecutions: row.avgMs !== null ? row.executions : 0,
    });
  }
  return [...merged.values()]
    .map(({ weightedMs, timedExecutions, ...pattern }) => ({
      ...pattern,
      avgDurationMs: timedExecutions > 0 ? Number((weightedMs / timedExecutions).toFixed(3)) : null,
    }))
    .sort((a, b) => (b.executions - a.executions) || a.queryHash.localeCompare(b.queryHash))
    .slice(0, maxQueries);
};

/** How many times the log saw each object used, by lower-case object name. Exported for tests. */
export const executionsByObject = (patterns: QueryPattern[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const pattern of patterns) {
    for (const table of pattern.tables) {
      const key = table.toLowerCase();
      totals.set(key, (totals.get(key) ?? 0) + pattern.executions);
    }
  }
  return totals;
};

const toLogRows = (rows: Row[]): QueryLogRow[] => rows.flatMap((row) => {
  const text = pick(row, 'query_text');
  const executions = toNumber(pick(row, 'executions'));
  if (typeof text !== 'string' || executions === null) return [];
  return [{ text, executions, avgMs: toNumber(pick(row, 'avg_ms')), lastRun: toDate(pick(row, 'last_run')) }];
});

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export type QueryLogReading = {
  patterns: QueryPattern[];
  /** False when the log was not read: importance then leaves query executions out. */
  read: boolean;
};

/**
 * Reads the query log when the settings allow it and records in `resources` whether it was used,
 * skipped or failed, and why. SQL Server reads Query Store, or the plan cache when Query Store is
 * off; PostgreSQL pg_stat_statements; MySQL performance_schema; SQLite has no log.
 */
export const readQueryLog = async (input: {
  edgeDbQuery: EdgeDbQueryFn;
  context: { dataSourceId: string; database?: string };
  dialect: HarvestDialect | null;
  settings: DbEnrichmentSettings;
  objectNames: Map<string, string>;
  resources: DbEnrichmentResourceTracker;
}): Promise<QueryLogReading> => {
  const { edgeDbQuery, context, dialect, settings, objectNames, resources } = input;
  const none: QueryLogReading = { patterns: [], read: false };
  if (!settings.queryLog.enabled) {
    resources.skipped('queryLog', 'disabled_in_settings');
    return none;
  }
  const plans = dialect ? buildQueryLogPlans(dialect, settings.queryLog) : [];
  if (plans.length === 0) {
    resources.skipped('queryLog', 'not_supported_for_dialect');
    return none;
  }
  const run = async (sql: string): Promise<Row[]> => {
    const result = await edgeDbQuery(sql, [], context);
    return (Array.isArray(result.data) ? result.data : []).filter((row): row is Row => Boolean(row) && typeof row === 'object');
  };

  let candidates: QueryLogPlan[] = plans;
  let note: string | undefined;
  if (dialect === 'SQL Server') {
    let state: string | null = null;
    try {
      const value = pick((await run(SQL_SERVER_QUERY_STORE_STATE_SQL))[0] ?? {}, 'state');
      state = typeof value === 'string' ? value.toUpperCase() : null;
    } catch {
      state = null;
    }
    if (state === 'READ_WRITE' || state === 'READ_ONLY') {
      candidates = plans.filter((plan) => plan.source === 'query_store');
    } else {
      candidates = plans.filter((plan) => plan.source === 'plan_cache');
      note = 'Query Store is off (or not readable) for this database; the plan cache was read instead.';
    }
  }

  let lastError: unknown = null;
  for (const plan of candidates) {
    try {
      const rows = toLogRows(await run(plan.sql));
      const patterns = buildQueryPatterns(rows, objectNames, plan.source, settings.queryLog.maxQueries);
      if (patterns.length === 0) {
        resources.set('queryLog', 'skipped', { reason: 'none_found', ...(note ? { detail: note } : {}) });
        return { patterns, read: true };
      }
      resources.set('queryLog', 'used', { count: patterns.length, ...(note ? { detail: note } : {}) });
      return { patterns, read: true };
    } catch (error) {
      lastError = error;
    }
  }
  const detail = errorText(lastError);
  if (dialect !== 'SQL Server' && LOG_MISSING_ERROR.test(detail)) {
    resources.skipped('queryLog', 'not_enabled_on_server', detail.slice(0, 500));
    return none;
  }
  if (note) {
    // Query Store off and the plan cache refused: say both.
    resources.failed('queryLog', new Error(`Query Store is off (or not readable) for this database, and the plan cache could not be read: ${detail}`));
    return none;
  }
  resources.failed('queryLog', lastError);
  return none;
};
