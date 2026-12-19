import type { LogsListQuery } from '../../../shared/api/contracts/logs/listQuery';
import { Op, type Order, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { containsInsensitive } from '../../db/controlPlaneTextFilters';
import { parseDateEnd, parseDateStart } from '../users/userQueryHelpers';
import { getHotAppLogModel, type HotAppLogRow } from '../retention/archiveSequelizeModels';
import {
  listWhereTreeToIr,
  parseListWhereTreeParam,
} from '../../../shared/ui/list-filter/listWhereFilter';
import { listWhereIrToSequelize } from '../../../shared/ui/list-filter/listWhereQuery';
import { DEFAULT_WHERE_OPERATORS } from '../../../shared/ui/where-builder/whereBuilderModel';
import { LOGS_LIST_WHERE_COLUMNS } from './logsListWhere';

type AppLogListRow = {
  id: number;
  timestamp: string;
  actor: string | null;
  callSuccess: boolean | null;
  failureReason: string | null;
  durationMs: number | null;
  level: string;
  context: string;
  message: string;
  messageSize: number;
  hasMeta: boolean;
  metaSize: number;
};

type AppLogDetailRow = {
  id: number;
  timestamp: string;
  actor: string | null;
  callSuccess: boolean | null;
  failureReason: string | null;
  durationMs: number | null;
  level: string;
  context: string;
  message: string;
  hasMeta?: boolean;
  hasmeta?: boolean;
  metaJson?: string | null;
  metajson?: string | null;
};

const SORT_COLUMN_MAP: Record<string, keyof HotAppLogRow> = {
  level: 'level',
  actor: 'actor',
  context: 'context',
  timestamp: 'createdAt',
  durationMs: 'durationMs',
  folder: 'message',
  functionName: 'message',
  key: 'message',
};

const appLogs = () => getHotAppLogModel(getControlPlaneSequelize());

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? '';

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

const mapCallSuccess = (value: unknown): boolean | null => {
  if (value === null || value === undefined) return null;
  return Number(value) === 1;
};

type AppLogListSource = Pick<
  HotAppLogRow,
  | 'id'
  | 'createdAt'
  | 'actor'
  | 'callSuccess'
  | 'failureReason'
  | 'durationMs'
  | 'level'
  | 'context'
  | 'message'
  | 'messageSize'
  | 'hasMeta'
  | 'metaSize'
>;

const mapListRow = (row: AppLogListSource): AppLogListRow => ({
  id: fromDbId(row.id),
  timestamp: toIsoString(row.createdAt),
  actor: row.actor,
  callSuccess: mapCallSuccess(row.callSuccess),
  failureReason: row.failureReason,
  durationMs: toNumberOrNull(row.durationMs),
  level: row.level,
  context: row.context,
  message: row.message,
  messageSize: Number(row.messageSize),
  hasMeta: Number(row.hasMeta) === 1,
  metaSize: Number(row.metaSize),
});

const LIST_ATTRIBUTES = [
  'id',
  'createdAt',
  'actor',
  'callSuccess',
  'failureReason',
  'durationMs',
  'level',
  'context',
  'message',
  'messageSize',
  'hasMeta',
  'metaSize',
] as const;

type AppLogWhere = Record<string | symbol, unknown>;

const buildLevelWhere = (level: LogsListQuery['level']): AppLogWhere => {
  if (!level) return {};
  if (Array.isArray(level)) {
    if (level.length === 0) return { id: '-1' };
    return { level: { [Op.in]: level } };
  }
  return { level };
};

const LOGS_WHERE_FIELDS = Object.keys(LOGS_LIST_WHERE_COLUMNS).map((id) => ({ id, label: id }));

const buildLogsWhere = (query: LogsListQuery): AppLogWhere => {
  if (query.where) {
    const tree = parseListWhereTreeParam(query.where, LOGS_WHERE_FIELDS, DEFAULT_WHERE_OPERATORS);
    const compiled = listWhereIrToSequelize(
      tree ? listWhereTreeToIr(tree, DEFAULT_WHERE_OPERATORS) : null,
      LOGS_LIST_WHERE_COLUMNS,
      Op as unknown as Record<string, symbol>,
    );
    return compiled ?? {};
  }

  const where: AppLogWhere = {
    ...buildLevelWhere(query.level),
  };

  const actorFilter = (query.actor ?? '').trim().toLowerCase();
  const contextFilter = (query.context ?? '').trim().toLowerCase();
  const folderFilter = (query.folder ?? '').trim().toLowerCase();
  const functionFilter = (query.functionName ?? '').trim().toLowerCase();
  const keyFilter = (query.key ?? '').trim().toLowerCase();
  const durationFilter = (query.duration ?? '').trim();
  const timestampFrom = (query.timestampFrom ?? '').trim();
  const timestampTo = (query.timestampTo ?? '').trim();

  if (actorFilter) {
    where.actor = containsInsensitive(actorFilter);
  }
  if (contextFilter) {
    where.context = containsInsensitive(contextFilter);
  }
  if (folderFilter) {
    where.message = containsInsensitive(`/${folderFilter}/`);
  }
  if (functionFilter) {
    where.message = containsInsensitive(functionFilter);
  } else if (keyFilter) {
    where.message = containsInsensitive(keyFilter);
  }
  if (durationFilter && /^\d+$/.test(durationFilter)) {
    where.durationMs = Number(durationFilter);
  }
  if (timestampFrom || timestampTo) {
    where.createdAt = {
      ...(timestampFrom ? { [Op.gte]: parseDateStart(timestampFrom) } : {}),
      ...(timestampTo ? { [Op.lte]: parseDateEnd(timestampTo) } : {}),
    };
  }
  if (query.callSuccess === 'true') {
    where.callSuccess = 1;
  } else if (query.callSuccess === 'false') {
    where.callSuccess = 0;
  }
  const requestId = (query.requestId ?? '').trim();
  if (requestId && /^[A-Za-z0-9._:-]{8,128}$/.test(requestId)) {
    where.metaJson = { [Op.like]: `%"requestId":"${requestId}"%` };
  }

  return where;
};

const buildOrder = (query: LogsListQuery): Order => {
  const sortColumn = SORT_COLUMN_MAP[query.sortBy ?? ''] ?? 'id';
  const sortDir = query.sortDir === 'asc' ? 'ASC' : 'DESC';
  // SQL Server rejects duplicate ORDER BY columns; PostgreSQL tolerates them.
  if (sortColumn === 'id') {
    return [['id', sortDir]];
  }
  return [[sortColumn, sortDir], ['id', 'DESC']];
};

async function listAppLogsWithLevel(
  levelFilter: string,
  contextFilter: string,
  actorFilter: string,
  limit: number,
) {
  const contextNeedle = contextFilter.trim().toLowerCase();
  const actorNeedle = actorFilter.trim().toLowerCase();
  const rows = await appLogs().findAll({
    attributes: [...LIST_ATTRIBUTES],
    where: {
      level: levelFilter,
      ...(contextNeedle ? { context: containsInsensitive(contextNeedle) } : {}),
      ...(actorNeedle ? { actor: containsInsensitive(actorNeedle) } : {}),
    },
    order: [['id', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map(mapListRow);
}

async function listAppLogs(
  contextFilter: string,
  actorFilter: string,
  limit: number,
) {
  const contextNeedle = contextFilter.trim().toLowerCase();
  const actorNeedle = actorFilter.trim().toLowerCase();
  const rows = await appLogs().findAll({
    attributes: [...LIST_ATTRIBUTES],
    where: {
      ...(contextNeedle ? { context: containsInsensitive(contextNeedle) } : {}),
      ...(actorNeedle ? { actor: containsInsensitive(actorNeedle) } : {}),
    },
    order: [['id', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map(mapListRow);
}

const usesIdDescKeyset = (query: LogsListQuery): boolean => {
  const sortColumn = SORT_COLUMN_MAP[query.sortBy ?? ''] ?? 'id';
  const sortDir = query.sortDir === 'asc' ? 'asc' : 'desc';
  return sortColumn === 'id' && sortDir === 'desc';
};

export async function listAppLogsFiltered(query: LogsListQuery): Promise<{
  items: AppLogListRow[];
  totalCount: number;
}> {
  const where = buildLogsWhere(query);
  const keyset = usesIdDescKeyset(query);
  const beforeId = keyset && query.beforeId && query.beforeId > 0 ? query.beforeId : undefined;
  const pagedWhere: AppLogWhere = beforeId
    ? { [Op.and]: [where, { id: { [Op.lt]: toDbBigint(beforeId) } }] }
    : where;
  const [rows, totalCount] = await Promise.all([
    appLogs().findAll({
      attributes: [...LIST_ATTRIBUTES],
      where: pagedWhere as WhereOptions<HotAppLogRow>,
      order: buildOrder(query),
      limit: query.limit,
      // id DESC pages seek `WHERE id < @last` instead of OFFSET on base_logs_app.
      ...(keyset ? {} : { offset: query.offset ?? 0 }),
      raw: true,
    }),
    appLogs().count({ where: where as WhereOptions<HotAppLogRow> }),
  ]);
  return { items: rows.map(mapListRow), totalCount };
}

async function countAppLogsByLevelsSince(levels: string[], sinceIso: string): Promise<number> {
  if (levels.length === 0) return 0;

  return appLogs().count({
    where: {
      level: { [Op.in]: levels },
      createdAt: { [Op.gte]: new Date(sinceIso) },
    },
  });
}

export async function findAppLogById(id: number) {
  const row = await appLogs().findOne({
    attributes: [
      'id',
      'createdAt',
      'actor',
      'callSuccess',
      'failureReason',
      'durationMs',
      'level',
      'context',
      'message',
      'hasMeta',
      'metaJson',
    ],
    where: { id: toDbBigint(id) },
    raw: true,
  });
  if (!row) return undefined;

  const hasMeta = Number(row.hasMeta) === 1;
  return {
    id: fromDbId(row.id),
    timestamp: toIsoString(row.createdAt),
    actor: row.actor,
    callSuccess: mapCallSuccess(row.callSuccess),
    failureReason: row.failureReason,
    durationMs: toNumberOrNull(row.durationMs),
    level: row.level,
    context: row.context,
    message: row.message,
    hasMeta,
    hasmeta: hasMeta,
    metaJson: row.metaJson,
    metajson: row.metaJson,
  } satisfies AppLogDetailRow;
}

export async function clearAppLogs() {
  await appLogs().destroy({ where: {} });
}
