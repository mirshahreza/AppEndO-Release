import { Op, type Sequelize, type WhereOptions } from 'sequelize';
import { getAiAgentRunModel, type AiAgentRunAttributes } from '../../domain/ai/aiControlPlaneSequelizeModels';
import { groupAiUsageByRunAndModel, listAiUsageCallsOfRun, type AiUsageRunModelTotals } from '../../domain/ai/aiUsageRepository';
import { getRecordEventModel, type RecordEventRow } from '../../domain/record-events/recordEventSequelizeModels';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { HttpError } from '../../errors/HttpError';
import {
  AGENT_RUN_FILTERS,
  AGENT_RUN_ORIGINS,
  type AgentRunCost,
  type AgentRunDetail,
  type AgentRunFilter,
  type AgentRunListPage,
  type AgentRunOrigin,
  type AgentRunStatusName,
  type AgentRunStep,
  type AgentRunSummary,
} from '../../../shared/api/contracts/ai/agentRunView';
import { describeAgentRunFailure } from './agentRunFailure';
import { AGENT_RUN_STALE_MS, AGENT_RUN_SUBJECT_KIND, isAgentRunActive } from './agentRuns';

/**
 * #203 — the runs of the agents for an admin: whose, when, the steps, why it failed, how long and at
 * what cost. The stored events hold what was asked and answered; only names, codes, numbers and
 * times leave this file. A new kind of step is added here field by field, never passed on whole.
 */

let testDeps: { sequelize: Sequelize; usernames: typeof loadUsernameMap } | null = null;
export const configureAgentRunViewForTests = (deps: typeof testDeps): void => { testDeps = deps; };

const db = (): Sequelize => testDeps?.sequelize ?? getControlPlaneSequelize();
const usernamesOf = (ids: number[]) => (testDeps?.usernames ?? loadUsernameMap)(ids);

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 7;
const MAX_DAYS = 365;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
/** Of a very long run only the end is read: that is where it failed. */
const MAX_EVENTS = 400;

const iso = (value: Date | string | null | undefined): string | null => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

const whole = (name: string, value: unknown, fallback: number, max: number): number => {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new HttpError(400, `${name} must be a whole number from 1 to ${max}.`);
  return number;
};

/** A `running` run nothing keeps alive was cut off, also before anyone opened it. */
const statusOf = (row: AiAgentRunAttributes): AgentRunStatusName => (
  row.status === 'running' && !isAgentRunActive(row) ? 'interrupted' : row.status as AgentRunStatusName
);

const filterWhere = (filter: AgentRunFilter, now: number): WhereOptions<AiAgentRunAttributes> => {
  const alive = new Date(now - AGENT_RUN_STALE_MS);
  switch (filter) {
    case 'all': return {};
    case 'problem': return {
      [Op.or]: [
        { status: { [Op.in]: ['failed', 'interrupted'] } },
        { status: 'running', heartbeatAt: { [Op.or]: [{ [Op.lt]: alive }, { [Op.is]: null }] } },
      ],
    } as WhereOptions<AiAgentRunAttributes>;
    case 'running': return { status: 'running', heartbeatAt: { [Op.gte]: alive } };
    default: return { status: filter };
  }
};

const costOf = (rows: readonly AiUsageRunModelTotals[]): AgentRunCost => ({
  modelCalls: rows.reduce((sum, row) => sum + row.calls, 0),
  inputTokens: rows.reduce((sum, row) => sum + row.inputTokens, 0),
  outputTokens: rows.reduce((sum, row) => sum + row.outputTokens, 0),
  costMicros: rows.reduce((sum, row) => sum + row.costMicros, 0),
  currency: rows.find((row) => row.currency)?.currency ?? null,
});

const payloadOf = (row: Pick<RecordEventRow, 'payload'>): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(row.payload ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
};

const objectOf = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

/** What started each run; a background run from before this was recorded is a plain task. */
const originsOf = async (rows: readonly AiAgentRunAttributes[]): Promise<Map<string, AgentRunOrigin>> => {
  const jobs = rows.filter((row) => row.trigger !== 'chat').map((row) => row.runKey);
  const origins = new Map<string, AgentRunOrigin>(rows.map((row) => [row.runKey, row.trigger === 'chat' ? 'chat' : 'task']));
  if (jobs.length === 0) return origins;
  const events = await getRecordEventModel(db()).findAll({
    attributes: ['subjectId', 'payload'],
    where: { subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: { [Op.in]: jobs }, eventKind: 'created' },
  });
  for (const event of events) {
    const origin = payloadOf(event).origin as AgentRunOrigin;
    if (AGENT_RUN_ORIGINS.includes(origin)) origins.set(event.subjectId, origin);
  }
  return origins;
};

const summariesOf = async (rows: readonly AiAgentRunAttributes[]): Promise<AgentRunSummary[]> => {
  if (rows.length === 0) return [];
  const [usage, origins, names] = await Promise.all([
    groupAiUsageByRunAndModel(rows.map((row) => row.runKey)),
    originsOf(rows),
    usernamesOf([...new Set(rows.map((row) => Number(row.userId)))]),
  ]);
  return rows.map((row) => {
    const status = statusOf(row);
    return {
      runId: row.runKey,
      status,
      origin: origins.get(row.runKey) ?? 'task',
      agentKey: row.agentKey,
      agentVersion: row.agentVersion,
      skillId: row.skillId,
      ownerUserId: Number(row.userId),
      ownerLabel: names.get(Number(row.userId)) ?? null,
      startedAt: iso(row.startedAt),
      // A run that was cut has no end of its own: its last sign of life is the closest there is.
      endedAt: iso(status === 'interrupted' ? row.heartbeatAt ?? row.endedAt : row.endedAt),
      failure: describeAgentRunFailure({ status, error: row.error }),
      cost: costOf(usage.filter((item) => item.runKey === row.runKey)),
    };
  });
};

export const listAgentRunsForAdmin = async (query: Record<string, unknown>, now: number = Date.now()): Promise<AgentRunListPage> => {
  const filter = (query.filter === undefined || query.filter === '' ? 'all' : query.filter) as AgentRunFilter;
  if (!AGENT_RUN_FILTERS.includes(filter)) throw new HttpError(400, `filter must be one of: ${AGENT_RUN_FILTERS.join(', ')}.`);
  if (query.work !== undefined && query.work !== '' && query.work !== 'chat' && query.work !== 'background') {
    throw new HttpError(400, 'work must be chat or background.');
  }
  const days = whole('days', query.days, DEFAULT_DAYS, MAX_DAYS);
  const page = whole('page', query.page, 1, 100_000);
  const pageSize = whole('pageSize', query.pageSize, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const userId = query.userId === undefined || query.userId === '' ? null : whole('userId', query.userId, 1, Number.MAX_SAFE_INTEGER);
  const rows = await getAiAgentRunModel(db()).findAll({
    // The saved state of a waiting run is large and holds the conversation.
    attributes: { exclude: ['resumeState'] },
    where: {
      startedAt: { [Op.gte]: new Date(now - days * DAY_MS) },
      ...(query.work ? { trigger: query.work === 'chat' ? 'chat' : 'job' } : {}),
      ...(userId ? { userId: String(userId) } : {}),
      ...filterWhere(filter, now),
    },
    // One more than the page tells whether there is a next one, without counting them all.
    order: [['id', 'DESC']],
    offset: (page - 1) * pageSize,
    limit: pageSize + 1,
  });
  return { items: await summariesOf(rows.slice(0, pageSize)), page, pageSize, hasMore: rows.length > pageSize };
};

const CODE = /^[a-z][a-z0-9_]{0,63}$/i;
const NAME = /^[\w.:/-]{1,200}$/;
const nameOrNull = (value: unknown, shape: RegExp = NAME): string | null => (typeof value === 'string' && shape.test(value) ? value : null);

const stepsOf = (events: readonly RecordEventRow[]): AgentRunStep[] => {
  const steps: AgentRunStep[] = [];
  const open = new Map<string, Extract<AgentRunStep, { kind: 'tool' }>>();
  for (const row of events) {
    const at = iso(row.occurredAt) ?? '';
    const payload = payloadOf(row);
    if (row.eventKind === 'status.changed') {
      const status = nameOrNull(payload.status, CODE);
      if (status) steps.push({ at, kind: 'status', status: status as AgentRunStatusName });
      continue;
    }
    const event = objectOf(payload.event);
    const callId = String(event.toolCallId ?? '');
    switch (event.type) {
      case 'tool_start': {
        const step = {
          at, kind: 'tool' as const, tool: nameOrNull(event.name) ?? '?', operationId: nameOrNull(objectOf(event.args).operationId),
          ok: null, errorCode: null, statusCode: null, durationMs: null,
        };
        open.set(callId, step);
        steps.push(step);
        break;
      }
      case 'tool_result': {
        const step = open.get(callId);
        if (!step) break;
        open.delete(callId);
        const result = objectOf(event.result);
        const statusCode = objectOf(result.data).statusCode;
        step.ok = typeof result.ok === 'boolean' ? result.ok : null;
        // Codes are ours; a tool that puts a sentence there may quote someone's data.
        step.errorCode = result.ok === false ? nameOrNull(result.error, CODE) : null;
        step.statusCode = typeof statusCode === 'number' ? statusCode : null;
        step.durationMs = Math.max(0, new Date(at).getTime() - new Date(step.at).getTime());
        break;
      }
      case 'approval_request':
        steps.push({ at, kind: 'approval', operationId: event.kind === 'api' ? nameOrNull(event.subject) : null });
        break;
      case 'mcp_warning':
        steps.push({ at, kind: 'connection', server: nameOrNull(event.serverId) ?? '?' });
        break;
      case 'iteration_limit':
        steps.push({ at, kind: 'step_limit' });
        break;
      case 'budget_spent':
        steps.push({ at, kind: 'budget_spent' });
        break;
      default:
    }
  }
  return steps;
};

export const readAgentRunForAdmin = async (runId: string): Promise<AgentRunDetail> => {
  const row = await getAiAgentRunModel(db()).findOne({ attributes: { exclude: ['resumeState'] }, where: { runKey: runId } });
  if (!row) throw new HttpError(404, 'Run not found.');
  const [[summary], events, calls] = await Promise.all([
    summariesOf([row]),
    getRecordEventModel(db()).findAll({
      where: { subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: runId, eventKind: { [Op.in]: ['agent.event', 'status.changed'] } },
      order: [['subjectSeq', 'DESC']],
      limit: MAX_EVENTS + 1,
    }),
    listAiUsageCallsOfRun(runId, MAX_EVENTS + 1),
  ]);
  const hasEarlierSteps = events.length > MAX_EVENTS || calls.length > MAX_EVENTS;
  const shownEvents = events.slice(0, MAX_EVENTS).reverse();
  const since = events.length > MAX_EVENTS ? iso(shownEvents[0]?.occurredAt) ?? '' : '';
  const models = calls.slice(-MAX_EVENTS).filter((call) => call.occurredAt >= since)
    .map((call): AgentRunStep => ({
      at: call.occurredAt,
      kind: 'model',
      modelId: call.modelId,
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
      costMicros: call.costMicros,
      currency: call.currency,
    }));
  // Stable: steps of the same moment keep the order they were stored in.
  const steps = [...stepsOf(shownEvents), ...models].sort((left, right) => (left.at < right.at ? -1 : left.at > right.at ? 1 : 0));
  return { ...summary!, steps, hasEarlierSteps };
};
