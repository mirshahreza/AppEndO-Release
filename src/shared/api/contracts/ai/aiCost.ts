import { AiValidationError } from './errors';

/**
 * #31 decision 28 — run cost and budgets: one contract for model prices, the usage ledger
 * (`base_ai_usage`), budget rules and the cost dashboard.
 *
 * Money is stored in micros (millionths of the currency unit). A price is per 1,000,000 tokens, so
 * `tokens × pricePerMillion` is already the cost in micros (no division).
 */

/** Price of one model in Settings → AI Models; an empty price counts as 0 ("no price"). */
export type AiModelPricing = {
  /** Price of 1M input tokens that were not read from the prompt cache. */
  inputPerMillion?: number;
  /** Price of 1M output tokens (reasoning tokens included). */
  outputPerMillion?: number;
  /** Price of 1M input tokens read from the prompt cache; empty = the input price. */
  cachedInputPerMillion?: number;
  /** ISO 4217 code, e.g. USD. Empty = USD. */
  currency?: string;
};

export const DEFAULT_AI_COST_CURRENCY = 'USD';
/** Upper bound of one price per 1M tokens (keeps cost_micros inside bigint for any real call). */
export const AI_PRICE_PER_MILLION_MAX = 100_000;

/** Token counts of one model call, as the AI SDK reports them. */
export type AiCallUsage = {
  /** All input tokens, cached ones included. */
  inputTokens: number;
  outputTokens: number;
  /** The part of `inputTokens` read from the prompt cache. */
  cachedInputTokens: number;
};

const roundPrice = (value: number): number => Math.round(value * 1_000_000) / 1_000_000;

const parsePrice = (value: unknown, label: string): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number) || number < 0 || number > AI_PRICE_PER_MILLION_MAX) {
    throw new AiValidationError(`${label} must be a number between 0 and ${AI_PRICE_PER_MILLION_MAX}.`);
  }
  return roundPrice(number);
};

/** Validates a model's price; undefined when nothing is set. */
export const normalizeAiModelPricing = (raw: unknown, modelId = 'model'): AiModelPricing | undefined => {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AiValidationError(`Model "${modelId}" pricing must be an object.`);
  }
  const input = raw as Record<string, unknown>;
  const currencyText = typeof input.currency === 'string' ? input.currency.trim().toUpperCase() : '';
  if (currencyText && !/^[A-Z]{3}$/.test(currencyText)) {
    throw new AiValidationError(`Model "${modelId}" pricing currency must be a 3-letter code such as USD.`);
  }
  const pricing: AiModelPricing = {
    inputPerMillion: parsePrice(input.inputPerMillion, `Model "${modelId}" input price`),
    outputPerMillion: parsePrice(input.outputPerMillion, `Model "${modelId}" output price`),
    cachedInputPerMillion: parsePrice(input.cachedInputPerMillion, `Model "${modelId}" cached input price`),
    currency: currencyText || undefined,
  };
  const hasPrice = pricing.inputPerMillion !== undefined
    || pricing.outputPerMillion !== undefined
    || pricing.cachedInputPerMillion !== undefined;
  if (!hasPrice) return undefined;
  return Object.fromEntries(Object.entries(pricing).filter(([, value]) => value !== undefined)) as AiModelPricing;
};

/** Whether a model has any price set (the dashboard shows "no price" otherwise). */
export const hasAiModelPrice = (pricing: AiModelPricing | undefined): boolean => Boolean(
  pricing && (pricing.inputPerMillion || pricing.outputPerMillion || pricing.cachedInputPerMillion),
);

/**
 * Cost of one call in micros. Cached input tokens use the cached price (or the input price when
 * none is set); the rest of the input uses the input price. A missing price counts as 0.
 */
export const computeAiCallCostMicros = (usage: AiCallUsage, pricing: AiModelPricing | undefined): number => {
  if (!pricing) return 0;
  const input = Math.max(0, usage.inputTokens);
  const cached = Math.min(input, Math.max(0, usage.cachedInputTokens));
  const output = Math.max(0, usage.outputTokens);
  const inputPrice = pricing.inputPerMillion ?? 0;
  const cachedPrice = pricing.cachedInputPerMillion ?? inputPrice;
  const outputPrice = pricing.outputPerMillion ?? 0;
  return Math.round((input - cached) * inputPrice + cached * cachedPrice + output * outputPrice);
};

/** A ledger amount in micros, as a currency amount. */
export const microsToAmount = (micros: number): number => micros / 1_000_000;
/** A currency amount, as micros. */
export const amountToMicros = (amount: number): number => Math.round(amount * 1_000_000);

// ── Kinds of work ──────────────────────────────────────────────────────────────────────────────

/**
 * Kind of work of a ledger row: `chat` (Ask), the eval kind of an agent run (`coding`, `sql`,
 * `workflow`, `workspace`, `package`, …), `draft:<task>`, `embedding`, `summary`, `enrichment`,
 * or `other` (a model call outside those paths, e.g. a connection test).
 */
export const AI_USAGE_KIND_MAX_LENGTH = 64;
export const AI_USAGE_DEFAULT_KIND = 'other';

/** Rows older than this are pruned by the daily sweep. */
export const AI_USAGE_RETENTION_DAYS = 400;

// ── Budgets ────────────────────────────────────────────────────────────────────────────────────

export const AI_BUDGET_SCOPES = ['user', 'role'] as const;
export type AiBudgetScope = (typeof AI_BUDGET_SCOPES)[number];
export const AI_BUDGET_PERIODS = ['day', 'week', 'month'] as const;
export type AiBudgetPeriod = (typeof AI_BUDGET_PERIODS)[number];
export const AI_BUDGET_RULES_MAX = 200;
/** Largest budget limit: 1,000,000,000 currency units. */
export const AI_BUDGET_LIMIT_MICROS_MAX = 1_000_000_000 * 1_000_000;

/**
 * One budget rule: the spend of a user (`target` = user id) or of everyone with a role (`target` =
 * role name) in the current day, week (from Monday) or month, all in UTC, may not pass
 * `limitMicros`. A role rule counts every call made by a user who had that role at the time. A user
 * rule for `AI_BUDGET_EVERY_USER` is a separate limit for each user, not one for all together.
 */
export type AiBudgetRule = {
  id: string;
  scope: AiBudgetScope;
  target: string;
  period: AiBudgetPeriod;
  limitMicros: number;
};

export const AI_BUDGET_EVERY_USER = '*';

/**
 * #327 P7 — the budget while an administrator has saved none: 20 USD a day for each user, far above
 * normal work. It is shown as a rule in Settings, where it can be changed. The number means
 * something only in USD, so with prices in another currency an administrator sets the first rule.
 */
export const DEFAULT_AI_BUDGET_RULES: readonly AiBudgetRule[] = [
  { id: 'every-user-daily', scope: 'user', target: AI_BUDGET_EVERY_USER, period: 'day', limitMicros: 20 * 1_000_000 },
];

export const effectiveAiBudgetRules = (
  settings: { budgets?: AiBudgetRule[]; models: ReadonlyArray<{ pricing?: AiModelPricing }> },
): readonly AiBudgetRule[] => {
  if (settings.budgets) return settings.budgets;
  const currency = settings.models.find((model) => model.pricing?.currency)?.pricing?.currency ?? DEFAULT_AI_COST_CURRENCY;
  return currency === DEFAULT_AI_COST_CURRENCY ? DEFAULT_AI_BUDGET_RULES : [];
};

const RULE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

const normalizeAiBudgetRule = (raw: unknown, index: number): AiBudgetRule => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AiValidationError(`Budget rule ${index + 1} must be an object.`);
  }
  const input = raw as Record<string, unknown>;
  const id = String(input.id ?? '').trim().toLowerCase();
  if (!RULE_ID_PATTERN.test(id)) {
    throw new AiValidationError(`Budget rule ${index + 1} needs an id of lowercase letters, numbers and dashes.`);
  }
  const scope = input.scope;
  if (!(AI_BUDGET_SCOPES as readonly unknown[]).includes(scope)) {
    throw new AiValidationError(`Budget rule ${index + 1}: scope must be user or role.`);
  }
  const period = input.period;
  if (!(AI_BUDGET_PERIODS as readonly unknown[]).includes(period)) {
    throw new AiValidationError(`Budget rule ${index + 1}: period must be day, week or month.`);
  }
  const rawTarget = String(input.target ?? '').trim();
  let target: string;
  if (scope === 'user' && rawTarget === AI_BUDGET_EVERY_USER) {
    target = AI_BUDGET_EVERY_USER;
  } else if (scope === 'user') {
    if (!/^\d+$/.test(rawTarget) || Number(rawTarget) <= 0 || !Number.isSafeInteger(Number(rawTarget))) {
      throw new AiValidationError(`Budget rule ${index + 1}: a user rule needs a user id, or * for every user.`);
    }
    target = String(Number(rawTarget));
  } else {
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(rawTarget)) {
      throw new AiValidationError(`Budget rule ${index + 1}: a role rule needs a role name.`);
    }
    target = rawTarget.toUpperCase();
  }
  const limitMicros = Number(input.limitMicros);
  if (!Number.isSafeInteger(limitMicros) || limitMicros <= 0 || limitMicros > AI_BUDGET_LIMIT_MICROS_MAX) {
    throw new AiValidationError(`Budget rule ${index + 1}: the limit must be more than 0.`);
  }
  return { id, scope: scope as AiBudgetScope, target, period: period as AiBudgetPeriod, limitMicros };
};

/** Validates the budget rules (Settings → AI → Budgets). Ids are unique; one rule per scope, target and period. */
export const normalizeAiBudgetRules = (raw: unknown): AiBudgetRule[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new AiValidationError('Budget rules must be a list.');
  if (raw.length > AI_BUDGET_RULES_MAX) {
    throw new AiValidationError(`At most ${AI_BUDGET_RULES_MAX} budget rules.`);
  }
  const rules = raw.map((rule, index) => normalizeAiBudgetRule(rule, index));
  const ids = new Set<string>();
  const targets = new Set<string>();
  for (const rule of rules) {
    if (ids.has(rule.id)) throw new AiValidationError(`Duplicate budget rule id "${rule.id}".`);
    ids.add(rule.id);
    const key = `${rule.scope}:${rule.target}:${rule.period}`;
    if (targets.has(key)) {
      throw new AiValidationError(`Two budget rules for ${rule.scope} ${rule.target} per ${rule.period}.`);
    }
    targets.add(key);
  }
  return rules;
};

/** Start of the current budget period (UTC): midnight, Monday midnight, or the 1st of the month. */
export const aiBudgetPeriodStart = (period: AiBudgetPeriod, now: Date = new Date()): Date => {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (period === 'day') return day;
  if (period === 'month') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - sinceMonday * 24 * 60 * 60 * 1000);
};

/** The rules that apply to a user with these roles. */
export const matchingAiBudgetRules = (
  rules: readonly AiBudgetRule[],
  userId: number,
  roles: readonly string[],
): AiBudgetRule[] => {
  const roleSet = new Set(roles.map((role) => role.trim().toUpperCase()));
  return rules.filter((rule) => (
    rule.scope === 'user' ? rule.target === String(userId) || rule.target === AI_BUDGET_EVERY_USER : roleSet.has(rule.target)
  ));
};

// ── Dashboard ──────────────────────────────────────────────────────────────────────────────────

export type AiCostTotals = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costMicros: number;
};

export type AiCostBreakdownRow = AiCostTotals & {
  /** User id, role name, model id or kind. */
  key: string;
  /** User name for a user row; the model's name for a model row. */
  label?: string;
  /** Model rows: false when the model has no price in Settings (its cost shows as "no price"). */
  priced?: boolean;
};

export type AiCostRunRow = AiCostTotals & {
  runKey: string;
  userId: number | null;
  userLabel?: string;
  chatSessionId: number | null;
  kind: string;
  firstAt: string;
  lastAt: string;
};

export type AiCostSummary = {
  from: string;
  to: string;
  currency: string;
  totals: AiCostTotals;
  byUser: AiCostBreakdownRow[];
  byRole: AiCostBreakdownRow[];
  byModel: AiCostBreakdownRow[];
  byKind: AiCostBreakdownRow[];
  topRuns: AiCostRunRow[];
};

export type AiMyUsage = {
  from: string;
  to: string;
  currency: string;
  totals: AiCostTotals;
  byKind: AiCostBreakdownRow[];
  /** The budgets that apply to the caller, with what is spent in the current period. */
  budgets: Array<{ period: AiBudgetPeriod; scope: AiBudgetScope; limitMicros: number; spentMicros: number }>;
};

/** Longest date range of one dashboard query. */
export const AI_COST_RANGE_MAX_DAYS = 400;
export const AI_COST_TOP_RUNS = 20;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The dashboard's date range: `from` and `to` are days (YYYY-MM-DD, UTC), `to` included. Default:
 * the last 30 days.
 */
export const parseAiCostRange = (
  input: { from?: unknown; to?: unknown },
  now: Date = new Date(),
): { from: Date; toExclusive: Date; fromDay: string; toDay: string } => {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const readDay = (value: unknown, label: string): Date | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const text = String(value).trim();
    const date = ISO_DAY.test(text) ? new Date(`${text}T00:00:00.000Z`) : undefined;
    if (!date || Number.isNaN(date.getTime())) throw new AiValidationError(`${label} must be a date (YYYY-MM-DD).`);
    return date;
  };
  const to = readDay(input.to, 'to') ?? today;
  const from = readDay(input.from, 'from') ?? new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
  if (from.getTime() > to.getTime()) throw new AiValidationError('from must be on or before to.');
  const days = Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (days > AI_COST_RANGE_MAX_DAYS) throw new AiValidationError(`The range may be at most ${AI_COST_RANGE_MAX_DAYS} days.`);
  return {
    from,
    toExclusive: new Date(to.getTime() + 24 * 60 * 60 * 1000),
    fromDay: from.toISOString().slice(0, 10),
    toDay: to.toISOString().slice(0, 10),
  };
};
