import { getDbEnrichmentQueryPatternModel } from './dbEnrichmentSequelizeModels';

/**
 * #112 Phase 6 — the query shapes read from a data source's query log. Each run replaces the
 * whole set: the log itself is the source of truth, this is only its latest reading.
 */

/** One equality between two columns of two tables, as the query wrote it. */
export type QueryPatternJoin = {
  leftTable: string;
  leftColumn: string;
  rightTable: string;
  rightColumn: string;
};

export type QueryPattern = {
  queryHash: string;
  queryText: string;
  statementKind: string;
  executions: number;
  avgDurationMs: number | null;
  lastExecutedAt: Date | null;
  tables: string[];
  joins: QueryPatternJoin[];
  logSource: string;
};

const WRITE_CHUNK = 200;

const parseArray = <T>(json: string): T[] => {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
};

export const replaceQueryPatterns = async (dataSourceId: string, runId: number | null, patterns: QueryPattern[]): Promise<void> => {
  const model = getDbEnrichmentQueryPatternModel();
  await model.destroy({ where: { dataSourceId } });
  const now = new Date();
  const rows = patterns.map((pattern) => ({
    dataSourceId,
    queryHash: pattern.queryHash,
    queryText: pattern.queryText,
    statementKind: pattern.statementKind,
    executions: pattern.executions,
    avgDurationMs: pattern.avgDurationMs,
    lastExecutedAt: pattern.lastExecutedAt,
    tablesJson: JSON.stringify(pattern.tables),
    joinsJson: JSON.stringify(pattern.joins),
    logSource: pattern.logSource,
    runId,
    updatedAt: now,
  }));
  for (let start = 0; start < rows.length; start += WRITE_CHUNK) {
    await model.bulkCreate(rows.slice(start, start + WRITE_CHUNK) as never[]);
  }
};

export const listQueryPatterns = async (dataSourceId: string): Promise<QueryPattern[]> => {
  const rows = await getDbEnrichmentQueryPatternModel().findAll({
    where: { dataSourceId },
    order: [['executions', 'DESC']],
    raw: true,
  });
  return rows.map((row) => ({
    queryHash: row.queryHash,
    queryText: row.queryText,
    statementKind: row.statementKind,
    executions: Number(row.executions),
    avgDurationMs: row.avgDurationMs === null || row.avgDurationMs === undefined ? null : Number(row.avgDurationMs),
    lastExecutedAt: row.lastExecutedAt ? new Date(row.lastExecutedAt) : null,
    tables: parseArray<string>(row.tablesJson),
    joins: parseArray<QueryPatternJoin>(row.joinsJson),
    logSource: row.logSource,
  }));
};
