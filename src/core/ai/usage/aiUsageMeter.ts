import { AsyncLocalStorage } from 'async_hooks';
import type { AiProviderKind } from '../../../shared/api/contracts/ai/types';
import type { AiCallUsage } from '../../../shared/api/contracts/ai/aiCost';
import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';

/**
 * #31 decision 28 — run cost and budgets, the core side.
 *
 * Every model call goes through the AI SDK adapter, which wraps each model it builds
 * (`aiSdk/aiSdkUsageMeter.ts`, embeddings in `aiSdk/aiSdkEmbeddings.ts`). Before a call it asks
 * `checkAiBudget`; after a call it hands the token counts to `recordAiUsage`. Both go to the sink the
 * server installs at boot (`aiUsageLedger.service.ts`): the ledger `base_ai_usage` and the budget
 * rules. Without a sink (tests, scripts) both do nothing.
 *
 * Who and what the call is for travels with the async context (`runWithAiUsageContext`): the user,
 * the kind of work, the run and the chat. A nested context keeps what its parent set and overrides
 * only its own fields (a history summary inside an agent run is kind `summary`, same user and run).
 */

export type AiUsageContext = {
  /** The user the call is for; a background job passes the user who started it. */
  userId?: number;
  /** Kind of work (see `AI_USAGE_DEFAULT_KIND` in `aiCost.ts`). */
  kind?: string;
  runKey?: string;
  chatSessionId?: number;
  audience?: AssistantAudienceScope['audience'];
};

/** The model a call goes to: the Settings → AI Models entry id and its provider. */
export type AiUsageTarget = {
  modelId: string;
  provider: AiProviderKind;
};

export type AiUsageEvent = AiUsageTarget & AiCallUsage & {
  context: AiUsageContext;
  occurredAt: Date;
};

export type AiUsageSink = {
  /** Throws `AiBudgetExceededError` when a budget that applies is spent. */
  checkBudget(target: AiUsageTarget, context: AiUsageContext): Promise<void>;
  /** Writes one ledger row; must never throw into the model call (failures are logged). */
  record(event: AiUsageEvent): Promise<void>;
};

const usageContextStorage = new AsyncLocalStorage<AiUsageContext>();
let sink: AiUsageSink | null = null;

export const runWithAiUsageContext = <T>(context: AiUsageContext, fn: () => Promise<T>): Promise<T> => {
  const parent = usageContextStorage.getStore();
  const defined = Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined));
  return usageContextStorage.run({ ...parent, ...defined }, fn);
};

export const currentAiUsageContext = (): AiUsageContext => usageContextStorage.getStore() ?? {};

export const setAiUsageSink = (next: AiUsageSink | null): void => {
  sink = next;
};

/**
 * Thrown before a model call when a budget that applies to the call's user is spent. The run
 * answers with a polite message instead of failing (`AiManager.processAgentRun`); no fallback
 * model is tried.
 */
export class AiBudgetExceededError extends Error {
  readonly code = 'AI_BUDGET_SPENT';

  constructor(readonly ruleId: string, readonly period: string) {
    super('The AI budget for this period is spent.');
    this.name = 'AiBudgetExceededError';
  }
}

export const isAiBudgetExceededError = (error: unknown): error is AiBudgetExceededError => (
  error instanceof AiBudgetExceededError
  || (error instanceof Error && (error as { code?: unknown }).code === 'AI_BUDGET_SPENT')
);

/** Before a model call: throws `AiBudgetExceededError` when a budget is spent. */
export const checkAiBudget = async (target: AiUsageTarget, kind?: string): Promise<void> => {
  if (!sink) return;
  const context = currentAiUsageContext();
  await sink.checkBudget(target, kind ? { ...context, kind } : context);
};

/** After a model call: records its tokens. Never throws and never delays the call's result. */
export const recordAiUsage = (target: AiUsageTarget, usage: AiCallUsage, kind?: string): void => {
  if (!sink) return;
  const context = currentAiUsageContext();
  const event: AiUsageEvent = {
    ...target,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cachedInputTokens: usage.cachedInputTokens,
    context: kind ? { ...context, kind } : context,
    occurredAt: new Date(),
  };
  try {
    void sink.record(event).catch(() => undefined);
  } catch {
    // A failing ledger never breaks the model call.
  }
};
