import type { AgentIterationTrace } from '../../../core/ai/agent/types';
import type { AgentMode } from '../../../shared/api/contracts/ai/agentTypes';
import { Op, QueryTypes } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentTraceModel,
  type AiAgentTraceAttributes,
} from './aiControlPlaneSequelizeModels';

type AgentTraceRow = {
  id: number;
  session_id: number | null;
  user_id: number;
  iteration: number;
  model_id: string | null;
  mode: string;
  policy_action: string | null;
  tool_name: string | null;
  args_hash: string | null;
  duration_ms: number | null;
  tokens_estimate: number | null;
  ok: boolean | null;
  error: string | null;
  summary: string | null;
  created_at: string;
};

type AgentTraceRecord = {
  id: number;
  sessionId: number | null;
  userId: number;
  iteration: number;
  modelId: string | null;
  mode: AgentMode;
  policyAction: string | null;
  toolName: string | null;
  argsHash: string | null;
  durationMs: number | null;
  tokensEstimate: number | null;
  ok: boolean | null;
  error: string | null;
  summary: string | null;
  createdAt: string;
};

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? '';

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

const mapTraceRow = (row: AiAgentTraceAttributes): AgentTraceRow => ({
  id: fromDbId(row.id),
  session_id: fromDbIdOrNull(row.sessionId),
  user_id: fromDbId(row.userId),
  iteration: Number(row.iteration),
  model_id: row.modelId,
  mode: row.mode,
  policy_action: row.policyAction,
  tool_name: row.toolName,
  args_hash: row.argsHash,
  duration_ms: toNumberOrNull(row.durationMs),
  tokens_estimate: toNumberOrNull(row.tokensEstimate),
  ok: row.ok === null || row.ok === undefined ? null : Boolean(row.ok),
  error: row.error,
  summary: row.summary,
  created_at: toIsoString(row.createdAt),
});

const toRecord = (row: AgentTraceRow): AgentTraceRecord => ({
  id: Number(row.id),
  sessionId: row.session_id !== null ? Number(row.session_id) : null,
  userId: Number(row.user_id),
  iteration: Number(row.iteration),
  modelId: row.model_id,
  mode: row.mode as AgentMode,
  policyAction: row.policy_action,
  toolName: row.tool_name,
  argsHash: row.args_hash,
  durationMs: row.duration_ms !== null ? Number(row.duration_ms) : null,
  tokensEstimate: row.tokens_estimate !== null ? Number(row.tokens_estimate) : null,
  ok: row.ok,
  error: row.error,
  summary: row.summary,
  createdAt: row.created_at,
});

export const insertAgentTraces = async (input: {
  sessionId?: number;
  userId: number;
  mode: AgentMode;
  traces: AgentIterationTrace[];
}): Promise<void> => {
  if (!input.traces.length) return;

  await getAiAgentTraceModel().bulkCreate(
    input.traces.map((trace) => ({
      sessionId: toDbBigintOrNull(input.sessionId),
      userId: toDbBigint(input.userId),
      iteration: trace.iteration,
      modelId: trace.modelId,
      mode: input.mode,
      policyAction: trace.policyAction,
      toolName: trace.toolName ?? null,
      argsHash: trace.argsHash ?? null,
      durationMs: trace.durationMs ?? null,
      tokensEstimate: trace.tokensEstimate ?? null,
      ok: trace.ok ?? null,
      error: trace.error ?? null,
      summary: trace.summary ?? null,
    })),
  );
};

export const listAgentTracesForSession = async (
  sessionId: number,
  userId: number,
): Promise<AgentTraceRecord[]> => {
  const rows = await getAiAgentTraceModel().findAll({
    where: {
      sessionId: toDbBigint(sessionId),
      userId: toDbBigint(userId),
    },
    order: [['iteration', 'ASC'], ['id', 'ASC']],
    raw: true,
  });

  return rows.map((row) => toRecord(mapTraceRow(row)));
};

const findLatestAgentTraceSession = async (
  sessionId: number,
  userId: number,
): Promise<AgentTraceRecord | undefined> => {
  const row = await getAiAgentTraceModel().findOne({
    where: {
      sessionId: toDbBigint(sessionId),
      userId: toDbBigint(userId),
    },
    order: [['id', 'DESC']],
    raw: true,
  });

  return row ? toRecord(mapTraceRow(row)) : undefined;
};

type AgentStatsSummary = {
  runsLast24h: number;
  toolCallsLast24h: number;
  tokensEstimateLast24h: number;
  appliesLast24h: number;
  applyRatePercent: number | null;
};

const last24Hours = (): Date => new Date(Date.now() - 24 * 60 * 60 * 1000);

export const getAgentStatsSummary = async (): Promise<AgentStatsSummary> => {
  const since = last24Hours();
  const traces = getAiAgentTraceModel();

  const [sessionRunCountRows, orphanRunCount, toolCallsLast24h, tokenSum, appliesLast24h] = await Promise.all([
    getControlPlaneSequelize().query<{ c: bigint | number | string | null }>(
      `SELECT COUNT(DISTINCT session_id) AS c
      FROM base_ai_agent_traces
      WHERE created_at >= :since
        AND session_id IS NOT NULL`,
      { replacements: { since }, type: QueryTypes.SELECT },
    ),
    traces.count({
      where: {
        createdAt: { [Op.gte]: since },
        sessionId: { [Op.is]: null },
      },
    }),
    traces.count({
      where: {
        createdAt: { [Op.gte]: since },
        toolName: { [Op.not]: null },
      },
    }),
    traces.sum('tokensEstimate', { where: { createdAt: { [Op.gte]: since } } }),
    getAiAgentApplySnapshotModel().count({
      where: {
        appliedAt: { [Op.gte]: since },
        rolledBackAt: { [Op.is]: null },
      },
    }),
  ]);

  const runsLast24h = Number(sessionRunCountRows[0]?.c ?? 0) + orphanRunCount;
  const tokensEstimateLast24h = Number(tokenSum ?? 0) || 0;

  return {
    runsLast24h,
    toolCallsLast24h,
    tokensEstimateLast24h,
    appliesLast24h,
    applyRatePercent: runsLast24h > 0
      ? Math.round((appliesLast24h / runsLast24h) * 100)
      : null,
  };
};
