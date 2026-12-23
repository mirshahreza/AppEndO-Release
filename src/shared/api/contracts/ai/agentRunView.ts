/**
 * #203 — what an admin sees of the runs of the agents (Settings → AI Models → Agent runs): whose,
 * when, which steps, what failed, how long and at what cost. Never what was asked, sent or
 * answered: no messages, titles, arguments or results.
 */

/** The states of an agent run (`base_ai_agent_runs.status`). */
export type AgentRunStatusName = 'running' | 'waiting_approval' | 'completed' | 'failed' | 'stopped' | 'interrupted';

export const AGENT_RUN_FILTERS = ['all', 'problem', 'running', 'waiting_approval', 'completed', 'stopped'] as const;
/** `problem`: failed or interrupted. */
export type AgentRunFilter = typeof AGENT_RUN_FILTERS[number];

export const AGENT_RUN_ORIGINS = ['chat', 'task', 'schedule', 'event', 'workflow'] as const;
/** What started the run. `task`: work the user sent to the background from a chat. */
export type AgentRunOrigin = typeof AGENT_RUN_ORIGINS[number];

export const AGENT_RUN_DAYS = [1, 7, 30, 90] as const;

/** Why a run failed or was cut. `other`: only the cleaned text of the error says it. */
export const AGENT_RUN_FAILURE_CODES = [
  'model_auth', 'model_busy', 'model_quota', 'model_unreachable', 'model_rejected', 'model_error', 'model_missing',
  'ai_disabled', 'budget_spent', 'timeout', 'interrupted', 'admin_stopped', 'permission',
  'step_limit', 'nothing_ran', 'change_failed', 'other',
] as const;
export type AgentRunFailureCode = typeof AGENT_RUN_FAILURE_CODES[number];

export type AgentRunFailure = {
  code: AgentRunFailureCode;
  /** The error's own text, with everything that could be someone's data taken out. */
  detail: string | null;
};

export type AgentRunCost = {
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  currency: string | null;
};

export type AgentRunSummary = {
  runId: string;
  status: AgentRunStatusName;
  origin: AgentRunOrigin;
  agentKey: string | null;
  agentVersion: number | null;
  skillId: string | null;
  ownerUserId: number;
  ownerLabel: string | null;
  startedAt: string | null;
  endedAt: string | null;
  failure: AgentRunFailure | null;
  cost: AgentRunCost;
};

export type AgentRunStep = { at: string } & (
  | {
    kind: 'tool';
    tool: string;
    /** The operation, when the tool runs one. */
    operationId: string | null;
    /** Null: no result was recorded (the run ended or waits before it). */
    ok: boolean | null;
    errorCode: string | null;
    statusCode: number | null;
    durationMs: number | null;
  }
  | { kind: 'model'; modelId: string; inputTokens: number; outputTokens: number; costMicros: number; currency: string }
  | { kind: 'approval'; operationId: string | null }
  | { kind: 'connection'; server: string }
  | { kind: 'step_limit' }
  | { kind: 'budget_spent' }
  | { kind: 'status'; status: AgentRunStatusName }
);

export type AgentRunDetail = AgentRunSummary & {
  steps: AgentRunStep[];
  /** Only the last steps are here; the run had more. */
  hasEarlierSteps: boolean;
};

export type AgentRunListPage = { items: AgentRunSummary[]; page: number; pageSize: number; hasMore: boolean };
