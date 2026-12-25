import { aiManager } from '../../../core/ai/AiManager';
import {
  AI_COST_TOP_RUNS,
  DEFAULT_AI_COST_CURRENCY,
  aiBudgetPeriodStart,
  effectiveAiBudgetRules,
  hasAiModelPrice,
  matchingAiBudgetRules,
  normalizeAiBudgetRules,
  parseAiCostRange,
  type AiBudgetRule,
  type AiCostBreakdownRow,
  type AiCostSummary,
  type AiCostTotals,
  type AiMyUsage,
} from '../../../shared/api/contracts/ai/aiCost';
import type { AiSettings } from '../../../shared/api/contracts/ai/types';
import {
  groupAiUsage,
  sumAiSpendSince,
  sumAiUsageTotals,
  topAiUsageRuns,
  unwrapRoles,
} from '../../domain/ai/aiUsageRepository';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import { getAiSettings, mergeAiBudgets } from '../../db/aiSettingsStore';
import { hydrateAiSettingsSecrets } from '../../domain/security/credentialVault/platformSettingsSecrets';

/**
 * #31 decision 28 — the cost dashboard (admins), the caller's own usage, and the budget rules in
 * Settings. All figures come from the usage ledger `base_ai_usage`; the currency shown is the one
 * set on the models' prices (USD when none).
 */

const byCostThenCalls = (left: AiCostTotals, right: AiCostTotals): number => (
  right.costMicros - left.costMicros || right.calls - left.calls
);

const addTotals = (into: AiCostTotals, row: AiCostTotals): void => {
  into.calls += row.calls;
  into.inputTokens += row.inputTokens;
  into.outputTokens += row.outputTokens;
  into.cachedInputTokens += row.cachedInputTokens;
  into.costMicros += row.costMicros;
};

const emptyTotals = (): AiCostTotals => ({ calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costMicros: 0 });

const currencyOf = (settings: AiSettings | null): string => (
  settings?.models.find((model) => model.pricing?.currency)?.pricing?.currency ?? DEFAULT_AI_COST_CURRENCY
);

/** Role rows: a call made by a user with two roles counts under both. */
export const rollUpRoles = (rows: Array<AiCostTotals & { key: string }>): AiCostBreakdownRow[] => {
  const byRole = new Map<string, AiCostTotals>();
  for (const row of rows) {
    const roles = unwrapRoles(row.key);
    for (const role of roles.length > 0 ? roles : ['']) {
      const totals = byRole.get(role) ?? emptyTotals();
      addTotals(totals, row);
      byRole.set(role, totals);
    }
  }
  return [...byRole.entries()].map(([key, totals]) => ({ key, ...totals })).sort(byCostThenCalls);
};

export type AiCostServiceDeps = {
  settings: () => AiSettings | null;
  usernames: (userIds: number[]) => Promise<Map<number, string>>;
  rolesOf: (userId: number) => Promise<string[]>;
  now: () => Date;
};

const defaultDeps = (): AiCostServiceDeps => ({
  settings: () => aiManager.getSettings(),
  usernames: (userIds) => loadUsernameMap(userIds),
  rolesOf: (userId) => getUserRolesForRequest(userId),
  now: () => new Date(),
});

export const createAiCostService = (deps: AiCostServiceDeps = defaultDeps()) => ({
  async summary(query: { from?: unknown; to?: unknown }): Promise<AiCostSummary> {
    const range = parseAiCostRange(query, deps.now());
    const settings = deps.settings();
    const [totals, users, roles, models, kinds, runs] = await Promise.all([
      sumAiUsageTotals(range.from, range.toExclusive),
      groupAiUsage('user_id', range.from, range.toExclusive),
      groupAiUsage('roles', range.from, range.toExclusive),
      groupAiUsage('model_id', range.from, range.toExclusive),
      groupAiUsage('kind', range.from, range.toExclusive),
      topAiUsageRuns(range.from, range.toExclusive, AI_COST_TOP_RUNS),
    ]);
    const userIds = [...users.map((row) => Number(row.key)), ...runs.map((run) => run.userId ?? 0)]
      .filter((id) => Number.isSafeInteger(id) && id > 0);
    const names = userIds.length > 0 ? await deps.usernames([...new Set(userIds)]) : new Map<number, string>();
    const modelEntries = new Map((settings?.models ?? []).map((model) => [model.id, model]));
    return {
      from: range.fromDay,
      to: range.toDay,
      currency: currencyOf(settings),
      totals,
      byUser: users
        .map((row) => ({ ...row, ...(row.key ? { label: names.get(Number(row.key)) ?? `#${row.key}` } : {}) }))
        .sort(byCostThenCalls),
      byRole: rollUpRoles(roles),
      byModel: models
        .map((row) => {
          const entry = modelEntries.get(row.key);
          return { ...row, ...(entry ? { label: entry.name } : {}), priced: hasAiModelPrice(entry?.pricing) };
        })
        .sort(byCostThenCalls),
      byKind: kinds.sort(byCostThenCalls),
      topRuns: runs.map((run) => ({
        ...run,
        ...(run.userId ? { userLabel: names.get(run.userId) ?? `#${run.userId}` } : {}),
      })),
    };
  },

  /** The caller's own usage and the budgets that apply to them. */
  async myUsage(userId: number, query: { from?: unknown; to?: unknown }): Promise<AiMyUsage> {
    const range = parseAiCostRange(query, deps.now());
    const settings = deps.settings();
    const [totals, kinds, roles] = await Promise.all([
      sumAiUsageTotals(range.from, range.toExclusive, { userId }),
      groupAiUsage('kind', range.from, range.toExclusive, { userId }),
      deps.rolesOf(userId),
    ]);
    const rules = matchingAiBudgetRules(settings ? effectiveAiBudgetRules(settings) : [], userId, roles);
    const budgets = await Promise.all(rules.map(async (rule) => ({
      period: rule.period,
      scope: rule.scope,
      limitMicros: rule.limitMicros,
      spentMicros: await sumAiSpendSince(
        rule.scope === 'user' ? { userId } : { role: rule.target },
        aiBudgetPeriodStart(rule.period, deps.now()),
      ),
    })));
    return {
      from: range.fromDay,
      to: range.toDay,
      currency: currencyOf(settings),
      totals,
      byKind: kinds.sort(byCostThenCalls),
      budgets,
    };
  },

  listBudgets(settingsPath: string): AiBudgetRule[] {
    return [...effectiveAiBudgetRules(getAiSettings(settingsPath))];
  },

  async replaceBudgets(settingsPath: string, payload: unknown): Promise<AiBudgetRule[]> {
    const rules = normalizeAiBudgetRules(
      payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as { rules?: unknown }).rules : payload,
    );
    const saved = await mergeAiBudgets(settingsPath, rules);
    aiManager.reloadFromSettings(await hydrateAiSettingsSecrets(saved));
    return saved.budgets ?? [];
  },
});

export type AiCostService = ReturnType<typeof createAiCostService>;
