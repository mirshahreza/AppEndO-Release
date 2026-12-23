import { cast, col, fn, Op, type Sequelize, type WhereOptions } from 'sequelize';
import type { AiCostTotals } from '../../../shared/api/contracts/ai/aiCost';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, toDbBigint } from '../../db/controlPlaneDbValues';
import { getAiUsageModel, type AiUsageAttributes } from './aiUsageSequelizeModels';

/**
 * #31 decision 28 — the one read and write path of the usage ledger `base_ai_usage`. Writes come
 * only from the metering sink (`aiUsageLedger.service.ts`); reads serve the budget check, the
 * cost dashboard and "my usage".
 */

let testSequelize: Sequelize | null = null;

export const configureAiUsageSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getAiUsageModel(db());

export type AiUsageInsert = {
  occurredAt: Date;
  userId: number | null;
  /** The user's roles; stored comma-wrapped. */
  roles: readonly string[];
  modelId: string;
  provider: string;
  kind: string;
  runKey: string | null;
  chatSessionId: number | null;
  audience: string | null;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costMicros: number;
  currency: string;
};

const INT_MAX = 2_147_483_647;
const clampInt = (value: number): number => Math.min(INT_MAX, Math.max(0, Math.round(value)));
const clip = (value: string, length: number): string => value.slice(0, length);

/** `,ADMIN,DEVELOPER,` — so `LIKE '%,ADMIN,%'` matches one role exactly. */
export const wrapRoles = (roles: readonly string[]): string | null => {
  const names = [...new Set(roles.map((role) => role.trim().toUpperCase()).filter(Boolean))].sort();
  if (names.length === 0) return null;
  const wrapped = `,${names.join(',')},`;
  return wrapped.length <= 512 ? wrapped : `${wrapped.slice(0, wrapped.lastIndexOf(',', 511))},`;
};

export const unwrapRoles = (value: string | null | undefined): string[] => (
  (value ?? '').split(',').map((role) => role.trim()).filter(Boolean)
);

export const insertAiUsage = async (row: AiUsageInsert): Promise<void> => {
  await model().create({
    occurredAt: row.occurredAt,
    userId: row.userId === null ? null : toDbBigint(row.userId),
    roles: wrapRoles(row.roles),
    modelId: clip(row.modelId, 128),
    provider: clip(row.provider, 32),
    kind: clip(row.kind, 64),
    runKey: row.runKey ? clip(row.runKey, 64) : null,
    chatSessionId: row.chatSessionId === null ? null : toDbBigint(row.chatSessionId),
    audience: row.audience ? clip(row.audience, 16) : null,
    inputTokens: clampInt(row.inputTokens),
    outputTokens: clampInt(row.outputTokens),
    cachedInputTokens: clampInt(row.cachedInputTokens),
    costMicros: Math.max(0, Math.round(row.costMicros)),
    currency: clip(row.currency, 3),
  });
};

const bigintType = (): string => (db().getDialect() === 'mysql' ? 'SIGNED' : 'BIGINT');
const sumOf = (column: string) => fn('SUM', cast(col(column), bigintType()));

const TOTAL_ATTRIBUTES = () => [
  [fn('COUNT', col('id')), 'calls'],
  [sumOf('input_tokens'), 'inputTokens'],
  [sumOf('output_tokens'), 'outputTokens'],
  [sumOf('cached_input_tokens'), 'cachedInputTokens'],
  [sumOf('cost_micros'), 'costMicros'],
] as [ReturnType<typeof fn>, string][];

type TotalsRow = { calls: unknown; inputTokens: unknown; outputTokens: unknown; cachedInputTokens: unknown; costMicros: unknown };

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toTotals = (row: TotalsRow | undefined): AiCostTotals => ({
  calls: num(row?.calls),
  inputTokens: num(row?.inputTokens),
  outputTokens: num(row?.outputTokens),
  cachedInputTokens: num(row?.cachedInputTokens),
  costMicros: num(row?.costMicros),
});

const rangeWhere = (from: Date, toExclusive: Date): WhereOptions<AiUsageAttributes> => ({
  occurredAt: { [Op.gte]: from, [Op.lt]: toExclusive },
});

/** What a budget rule has spent since `since`: one user's calls, or every call by a user with the role. */
export const sumAiSpendSince = async (
  scope: { userId: number } | { role: string },
  since: Date,
): Promise<number> => {
  const where: WhereOptions<AiUsageAttributes> = {
    occurredAt: { [Op.gte]: since },
    ...('userId' in scope
      ? { userId: toDbBigint(scope.userId) }
      : { roles: { [Op.like]: `%,${scope.role.trim().toUpperCase()},%` } }),
  };
  const [row] = await model().findAll({ attributes: [[sumOf('cost_micros'), 'costMicros']], where, raw: true }) as unknown as Array<{ costMicros: unknown }>;
  return num(row?.costMicros);
};

export const sumAiUsageTotals = async (
  from: Date,
  toExclusive: Date,
  filter: { userId?: number } = {},
): Promise<AiCostTotals> => {
  const where = {
    ...rangeWhere(from, toExclusive),
    ...(filter.userId !== undefined ? { userId: toDbBigint(filter.userId) } : {}),
  };
  const [row] = await model().findAll({ attributes: TOTAL_ATTRIBUTES(), where, raw: true }) as unknown as TotalsRow[];
  return toTotals(row);
};

export type AiUsageGroupColumn = 'user_id' | 'roles' | 'model_id' | 'kind';

/** Totals per value of one column (null user or roles grouped as ""). */
export const groupAiUsage = async (
  column: AiUsageGroupColumn,
  from: Date,
  toExclusive: Date,
  filter: { userId?: number } = {},
): Promise<Array<AiCostTotals & { key: string }>> => {
  const where = {
    ...rangeWhere(from, toExclusive),
    ...(filter.userId !== undefined ? { userId: toDbBigint(filter.userId) } : {}),
  };
  const rows = await model().findAll({
    attributes: [[col(column), 'groupKey'], ...TOTAL_ATTRIBUTES()],
    where,
    group: [col(column)],
    raw: true,
  }) as unknown as Array<TotalsRow & { groupKey: unknown }>;
  return rows.map((row) => ({
    key: row.groupKey === null || row.groupKey === undefined ? '' : String(row.groupKey),
    ...toTotals(row),
  }));
};

export type AiUsageRunTotals = AiCostTotals & {
  runKey: string;
  userId: number | null;
  chatSessionId: number | null;
  kind: string;
  firstAt: string;
  lastAt: string;
};

/** The runs that cost the most in the range (calls without a run are left out). */
export const topAiUsageRuns = async (from: Date, toExclusive: Date, limit: number): Promise<AiUsageRunTotals[]> => {
  const rows = await model().findAll({
    attributes: [
      [col('run_key'), 'runKey'],
      [fn('MAX', col('user_id')), 'userId'],
      [fn('MAX', col('chat_session_id')), 'chatSessionId'],
      [fn('MAX', col('kind')), 'kind'],
      [fn('MIN', col('occurred_at')), 'firstAt'],
      [fn('MAX', col('occurred_at')), 'lastAt'],
      ...TOTAL_ATTRIBUTES(),
    ],
    where: { ...rangeWhere(from, toExclusive), runKey: { [Op.ne]: null } },
    group: [col('run_key')],
    order: [[sumOf('cost_micros'), 'DESC'], [col('run_key'), 'ASC']],
    limit,
    raw: true,
  }) as unknown as Array<TotalsRow & {
    runKey: unknown; userId: unknown; chatSessionId: unknown; kind: unknown; firstAt: unknown; lastAt: unknown;
  }>;
  return rows
    .map((row) => ({
      runKey: String(row.runKey),
      userId: row.userId === null || row.userId === undefined ? null : num(row.userId),
      chatSessionId: row.chatSessionId === null || row.chatSessionId === undefined ? null : num(row.chatSessionId),
      kind: String(row.kind ?? ''),
      firstAt: fromDbDate(row.firstAt)?.toISOString() ?? '',
      lastAt: fromDbDate(row.lastAt)?.toISOString() ?? '',
      ...toTotals(row),
    }))
    .sort((left, right) => right.costMicros - left.costMicros || right.inputTokens + right.outputTokens - (left.inputTokens + left.outputTokens))
    .slice(0, limit);
};

/** Deletes rows older than `before`; returns how many. */
export const pruneAiUsageBefore = async (before: Date): Promise<number> => (
  model().destroy({ where: { occurredAt: { [Op.lt]: before } } })
);

export type AiUsageRunModelTotals = AiCostTotals & { runKey: string; modelId: string; currency: string };

/** Totals per run and model for the given run keys (a run's own report, e.g. DB Enrichment). */
export const groupAiUsageByRunAndModel = async (runKeys: string[]): Promise<AiUsageRunModelTotals[]> => {
  if (runKeys.length === 0) return [];
  const rows = await model().findAll({
    attributes: [
      [col('run_key'), 'runKey'],
      [col('model_id'), 'modelId'],
      [fn('MAX', col('currency')), 'currency'],
      ...TOTAL_ATTRIBUTES(),
    ],
    where: { runKey: { [Op.in]: runKeys } },
    group: [col('run_key'), col('model_id')],
    raw: true,
  }) as unknown as Array<TotalsRow & { runKey: unknown; modelId: unknown; currency: unknown }>;
  return rows.map((row) => ({
    runKey: String(row.runKey),
    modelId: String(row.modelId ?? ''),
    currency: String(row.currency ?? ''),
    ...toTotals(row),
  }));
};

export type AiUsageRunCall = {
  occurredAt: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  currency: string;
};

/** #203 — the last `limit` model calls of one run, oldest first. */
export const listAiUsageCallsOfRun = async (runKey: string, limit: number): Promise<AiUsageRunCall[]> => {
  const rows = await model().findAll({ where: { runKey }, order: [['id', 'DESC']], limit });
  return rows.reverse().map((row) => ({
    occurredAt: fromDbDate(row.occurredAt)?.toISOString() ?? '',
    modelId: row.modelId,
    inputTokens: num(row.inputTokens),
    outputTokens: num(row.outputTokens),
    costMicros: num(row.costMicros),
    currency: row.currency,
  }));
};
