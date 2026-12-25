import { Op } from 'sequelize';
import { aiManager } from '../../../core/ai/AiManager';
import { currentRunAttribution } from '../../../core/ai/agent/runAttribution';
import {
  AiBudgetExceededError,
  setAiUsageSink,
  type AiUsageContext,
  type AiUsageEvent,
  type AiUsageSink,
  type AiUsageTarget,
} from '../../../core/ai/usage/aiUsageMeter';
import { logger } from '../../../core/logging/Logger';
import {
  AI_BUDGET_EVERY_USER,
  AI_USAGE_DEFAULT_KIND,
  DEFAULT_AI_COST_CURRENCY,
  aiBudgetPeriodStart,
  computeAiCallCostMicros,
  effectiveAiBudgetRules,
  matchingAiBudgetRules,
  microsToAmount,
  type AiBudgetRule,
} from '../../../shared/api/contracts/ai/aiCost';
import type { AiSettings } from '../../../shared/api/contracts/ai/types';
import { getRecordEventRequestScope } from '../../domain/client-context/requestAls';
import { insertAiUsage, sumAiSpendSince, type AiUsageInsert } from '../../domain/ai/aiUsageRepository';
import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import { getUserNotificationModel } from '../../domain/users/userSequelizeModels';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { dispatchNotificationForRole } from '../notifications/notificationDispatch';
import { agentNotice } from './agentNotices';

/**
 * #31 decision 28 — the server side of run cost and budgets: the sink the AI SDK adapter's
 * metering calls (`core/ai/usage/aiUsageMeter.ts`).
 *
 * - `record` writes one `base_ai_usage` row per model call: the user (the usage context's user, or
 *   the signed-in caller of the HTTP request), their roles, the model and provider, the kind of
 *   work, the run and chat, the tokens, and the cost from the model's price in Settings → AI Models.
 *   A failure is logged and never reaches the model call.
 * - `checkBudget` runs before each call: for every budget rule that applies to the call's user, the
 *   spend in the current period is summed; when it reached the limit, admins get one notification
 *   per rule and period, and the call is refused (`AiBudgetExceededError`). A call with no user
 *   (a system task) has no budget.
 */

export const AI_BUDGET_NOTIFICATION_SOURCE = 'ai.budget';

type Caller = { userId: number; roles: string[] };

export type AiUsageLedgerDeps = {
  settings: () => AiSettings | null;
  /** The signed-in user of the HTTP request the call runs in, if any. */
  requestAuth: () => Caller | undefined;
  /** Run and chat of the request scope (a request the assistant made in process). */
  requestRun: () => { runKey?: string; chatSessionId?: number };
  rolesOf: (userId: number) => Promise<string[]>;
  insert: (row: AiUsageInsert) => Promise<void>;
  sumSpend: (scope: { userId: number } | { role: string }, since: Date) => Promise<number>;
  /** Whether admins were already told that this rule's budget for this period is spent. */
  wasNotified: (budgetKey: string) => Promise<boolean>;
  notifyAdmins: (input: { textFor: (userId: number) => Promise<{ title: string; body: string }>; metadata: Record<string, unknown> }) => Promise<void>;
  userLabel: (userId: number) => Promise<string>;
  now: () => Date;
};

const positiveInt = (value: unknown): number | undefined => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
};

const defaultDeps = (): AiUsageLedgerDeps => ({
  settings: () => aiManager.getSettings(),
  requestAuth: () => {
    const auth = getRecordEventRequestScope()?.req.auth;
    const userId = positiveInt(auth?.userId);
    if (!auth || !userId) return undefined;
    return { userId, roles: auth.roles?.length ? auth.roles : auth.role ? [auth.role] : [] };
  },
  requestRun: () => {
    const scope = getRecordEventRequestScope();
    return { runKey: scope?.agentRunId, chatSessionId: scope?.agentChatSessionId };
  },
  rolesOf: (userId) => getUserRolesForRequest(userId),
  insert: insertAiUsage,
  sumSpend: sumAiSpendSince,
  wasNotified: async (budgetKey) => (await getUserNotificationModel().count({
    where: {
      source: AI_BUDGET_NOTIFICATION_SOURCE,
      metadataJson: { [Op.like]: `%"budgetKey":"${budgetKey}"%` },
    },
  })) > 0,
  notifyAdmins: async (input) => {
    await dispatchNotificationForRole({
      roleId: 'ADMIN',
      textFor: input.textFor,
      eventType: AI_BUDGET_NOTIFICATION_SOURCE,
      severity: 'warning',
      metadata: input.metadata,
    });
  },
  userLabel: async (userId) => (await loadUsernameMap([userId])).get(userId) ?? `#${userId}`,
  now: () => new Date(),
});

export const createAiUsageLedger = (deps: AiUsageLedgerDeps = defaultDeps()): AiUsageSink & {
  /** The user and roles a call is for; undefined for a call with no user. */
  resolveCaller(context: AiUsageContext): Promise<Caller | undefined>;
} => {
  const notified = new Set<string>();

  const resolveCaller = async (context: AiUsageContext): Promise<Caller | undefined> => {
    const fromRequest = deps.requestAuth();
    const userId = context.userId ?? fromRequest?.userId;
    if (!userId) return undefined;
    if (fromRequest && fromRequest.userId === userId) return fromRequest;
    try {
      return { userId, roles: await deps.rolesOf(userId) };
    } catch {
      return { userId, roles: [] };
    }
  };

  const notifyOnce = async (rule: AiBudgetRule, callerId: number, periodStart: Date, spentMicros: number, currency: string): Promise<void> => {
    // A rule for every user is spent by one user at a time: admins hear of each.
    const target = rule.target === AI_BUDGET_EVERY_USER ? String(callerId) : rule.target;
    const budgetKey = `${rule.id}:${target === rule.target ? '' : `${target}:`}${rule.period}:${periodStart.toISOString().slice(0, 10)}`;
    if (notified.has(budgetKey)) return;
    notified.add(budgetKey);
    try {
      if (await deps.wasNotified(budgetKey)) return;
      const name = rule.scope === 'user' ? await deps.userLabel(Number(target)) : rule.target;
      const amounts = {
        limit: `${microsToAmount(rule.limitMicros)} ${currency}`,
        spent: `${microsToAmount(spentMicros)} ${currency}`,
        date: periodStart.toISOString().slice(0, 10),
      };
      await deps.notifyAdmins({
        textFor: async (userId) => ({
          title: await agentNotice(userId, `budgetSpent.${rule.scope}`, { name }),
          body: await agentNotice(userId, `budgetSpent.${rule.period}`, amounts),
        }),
        metadata: { budgetKey, ruleId: rule.id, scope: rule.scope, target, period: rule.period, limitMicros: rule.limitMicros, spentMicros },
      });
    } catch (error) {
      notified.delete(budgetKey);
      logger.warn('AiBudget', 'Could not notify admins that a budget is spent', {
        ruleId: rule.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const budgetCurrency = (settings: AiSettings): string => (
    settings.models.find((model) => model.pricing?.currency)?.pricing?.currency ?? DEFAULT_AI_COST_CURRENCY
  );

  return {
    resolveCaller,

    async checkBudget(_target: AiUsageTarget, context: AiUsageContext): Promise<void> {
      const settings = deps.settings();
      const rules = settings ? effectiveAiBudgetRules(settings) : [];
      if (!settings || rules.length === 0) return;
      const caller = await resolveCaller(context);
      if (!caller) return;
      const now = deps.now();
      for (const rule of matchingAiBudgetRules(rules, caller.userId, caller.roles)) {
        const periodStart = aiBudgetPeriodStart(rule.period, now);
        // eslint-disable-next-line no-await-in-loop
        const spent = await deps.sumSpend(rule.scope === 'user' ? { userId: caller.userId } : { role: rule.target }, periodStart);
        if (spent >= rule.limitMicros) {
          // eslint-disable-next-line no-await-in-loop
          await notifyOnce(rule, caller.userId, periodStart, spent, budgetCurrency(settings));
          throw new AiBudgetExceededError(rule.id, rule.period);
        }
      }
    },

    async record(event: AiUsageEvent): Promise<void> {
      try {
        const settings = deps.settings();
        const pricing = settings?.models.find((model) => model.id === event.modelId)?.pricing;
        const caller = await resolveCaller(event.context);
        const run = deps.requestRun();
        const attribution = currentRunAttribution();
        await deps.insert({
          occurredAt: event.occurredAt,
          userId: caller?.userId ?? null,
          roles: caller?.roles ?? [],
          modelId: event.modelId,
          provider: event.provider,
          kind: event.context.kind?.trim() || AI_USAGE_DEFAULT_KIND,
          runKey: event.context.runKey ?? attribution?.runId ?? run.runKey ?? null,
          chatSessionId: event.context.chatSessionId ?? attribution?.chatSessionId ?? run.chatSessionId ?? null,
          audience: event.context.audience ?? null,
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          cachedInputTokens: event.cachedInputTokens,
          costMicros: computeAiCallCostMicros(event, pricing),
          currency: pricing?.currency ?? DEFAULT_AI_COST_CURRENCY,
        });
      } catch (error) {
        logger.warn('AiUsage', 'Could not write the usage ledger row', {
          modelId: event.modelId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
};

/** Installs the ledger as the metering sink (server boot). */
export const installAiUsageLedger = (): void => {
  setAiUsageSink(createAiUsageLedger());
};
