import { describe, expect, it } from 'vitest';
import {
  aiBudgetPeriodStart,
  amountToMicros,
  computeAiCallCostMicros,
  hasAiModelPrice,
  matchingAiBudgetRules,
  microsToAmount,
  normalizeAiBudgetRules,
  normalizeAiModelPricing,
  parseAiCostRange,
} from '../aiCost';
import { AiValidationError } from '../errors';
import { normalizeAiSettings } from '../validators';
import { DEFAULT_AI_SETTINGS } from '../constants';

/** #31 decision 28 — prices, cost math, budget rules and the dashboard range. */

describe('cost of a call', () => {
  const pricing = { inputPerMillion: 3, cachedInputPerMillion: 0.3, outputPerMillion: 15 };

  it('prices uncached input, cached input and output per 1M tokens, in micros', () => {
    // 800k × 3 + 200k × 0.3 + 50k × 15 = 2.4 + 0.06 + 0.75 = 3.21
    expect(computeAiCallCostMicros({ inputTokens: 1_000_000, cachedInputTokens: 200_000, outputTokens: 50_000 }, pricing)).toBe(3_210_000);
    expect(microsToAmount(3_210_000)).toBe(3.21);
    expect(amountToMicros(3.21)).toBe(3_210_000);
  });

  it('cached input falls back to the input price; a missing price counts as 0', () => {
    expect(computeAiCallCostMicros({ inputTokens: 1000, cachedInputTokens: 600, outputTokens: 0 }, { inputPerMillion: 2 })).toBe(2000);
    expect(computeAiCallCostMicros({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 1000 }, { outputPerMillion: 4 })).toBe(4000);
    expect(computeAiCallCostMicros({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 1000 }, undefined)).toBe(0);
    // More cached than input (a provider quirk) never goes negative.
    expect(computeAiCallCostMicros({ inputTokens: 100, cachedInputTokens: 500, outputTokens: 0 }, pricing)).toBe(30);
    expect(hasAiModelPrice(undefined)).toBe(false);
    expect(hasAiModelPrice({ currency: 'USD' })).toBe(false);
    expect(hasAiModelPrice({ outputPerMillion: 1 })).toBe(true);
  });
});

describe('settings validation', () => {
  it('normalizes a price: numbers from text, currency upper-cased, empty is no price', () => {
    expect(normalizeAiModelPricing({ inputPerMillion: '2.5', outputPerMillion: 10, currency: 'eur' })).toEqual({
      inputPerMillion: 2.5, outputPerMillion: 10, currency: 'EUR',
    });
    expect(normalizeAiModelPricing({ inputPerMillion: '', currency: 'USD' })).toBeUndefined();
    expect(normalizeAiModelPricing(undefined)).toBeUndefined();
    expect(() => normalizeAiModelPricing({ inputPerMillion: -1 })).toThrow(AiValidationError);
    expect(() => normalizeAiModelPricing({ inputPerMillion: 1, currency: 'dollars' })).toThrow(/3-letter/);
  });

  it('validates budget rules: ids, user ids, role names, limits and duplicates', () => {
    expect(normalizeAiBudgetRules([
      { id: 'Alice-Day', scope: 'user', target: ' 007 ', period: 'day', limitMicros: 5_000_000 },
      { id: 'editors', scope: 'role', target: 'editor', period: 'month', limitMicros: 1 },
    ])).toEqual([
      { id: 'alice-day', scope: 'user', target: '7', period: 'day', limitMicros: 5_000_000 },
      { id: 'editors', scope: 'role', target: 'EDITOR', period: 'month', limitMicros: 1 },
    ]);
    expect(normalizeAiBudgetRules(undefined)).toEqual([]);
    expect(() => normalizeAiBudgetRules({})).toThrow(/list/);
    expect(() => normalizeAiBudgetRules([{ id: 'x', scope: 'user', target: 'bob', period: 'day', limitMicros: 1 }])).toThrow(/user id/);
    expect(() => normalizeAiBudgetRules([{ id: 'x', scope: 'role', target: 'a b', period: 'day', limitMicros: 1 }])).toThrow(/role name/);
    expect(() => normalizeAiBudgetRules([{ id: 'x', scope: 'team', target: '1', period: 'day', limitMicros: 1 }])).toThrow(/scope/);
    expect(() => normalizeAiBudgetRules([{ id: 'x', scope: 'user', target: '1', period: 'year', limitMicros: 1 }])).toThrow(/period/);
    expect(() => normalizeAiBudgetRules([{ id: 'x', scope: 'user', target: '1', period: 'day', limitMicros: 0 }])).toThrow(/limit/);
    expect(() => normalizeAiBudgetRules([
      { id: 'a', scope: 'user', target: '1', period: 'day', limitMicros: 1 },
      { id: 'a', scope: 'user', target: '2', period: 'day', limitMicros: 1 },
    ])).toThrow(/Duplicate/);
    expect(() => normalizeAiBudgetRules([
      { id: 'a', scope: 'user', target: '1', period: 'day', limitMicros: 1 },
      { id: 'b', scope: 'user', target: '01', period: 'day', limitMicros: 2 },
    ])).toThrow(/Two budget rules/);
  });

  it('AI settings keep prices and budgets, and leave them out when unset', () => {
    const model = {
      id: 'gpt-test', name: 'GPT test', provider: 'openai' as const, modelId: 'gpt-test', enabled: true,
      capabilities: { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false },
    };
    const base = { ...DEFAULT_AI_SETTINGS, models: [model] };
    const plain = normalizeAiSettings(base);
    expect(plain).not.toHaveProperty('budgets');
    expect(plain.models.find((entry) => entry.id === 'gpt-test')).not.toHaveProperty('pricing');

    const withCost = normalizeAiSettings({
      ...base,
      models: [{ ...base.models[0]!, pricing: { inputPerMillion: 1, outputPerMillion: 2 } }],
      budgets: [{ id: 'all-admins', scope: 'role', target: 'ADMIN', period: 'week', limitMicros: 10 }],
    });
    expect(withCost.models.find((entry) => entry.id === 'gpt-test')!.pricing).toEqual({ inputPerMillion: 1, outputPerMillion: 2 });
    expect(withCost.budgets).toEqual([{ id: 'all-admins', scope: 'role', target: 'ADMIN', period: 'week', limitMicros: 10 }]);
  });
});

describe('periods and matching', () => {
  it('starts a day at UTC midnight, a week on Monday and a month on the 1st', () => {
    const sunday = new Date('2026-12-20T23:30:00.000Z');
    expect(aiBudgetPeriodStart('day', sunday).toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(aiBudgetPeriodStart('week', sunday).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(aiBudgetPeriodStart('week', new Date('2026-12-14T00:00:00.000Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(aiBudgetPeriodStart('month', sunday).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('matches user rules by id and role rules by any of the roles', () => {
    const rules = normalizeAiBudgetRules([
      { id: 'u7', scope: 'user', target: '7', period: 'day', limitMicros: 1 },
      { id: 'ed', scope: 'role', target: 'EDITOR', period: 'day', limitMicros: 1 },
      { id: 'ad', scope: 'role', target: 'ADMIN', period: 'day', limitMicros: 1 },
    ]);
    expect(matchingAiBudgetRules(rules, 7, ['editor']).map((rule) => rule.id)).toEqual(['u7', 'ed']);
    expect(matchingAiBudgetRules(rules, 8, ['ADMIN']).map((rule) => rule.id)).toEqual(['ad']);
    expect(matchingAiBudgetRules(rules, 9, [])).toEqual([]);
  });

  it('reads the dashboard range: default last 30 days, `to` included, at most 400 days', () => {
    const now = new Date('2026-12-19T15:00:00.000Z');
    expect(parseAiCostRange({}, now)).toMatchObject({ fromDay: '2026-11-20', toDay: '2026-12-19' });
    expect(parseAiCostRange({ from: '2026-12-01', to: '2026-12-01' }, now).toExclusive.toISOString()).toBe('2026-12-02T00:00:00.000Z');
    expect(() => parseAiCostRange({ from: '2026-12-02', to: '2026-12-01' }, now)).toThrow(/on or before/);
    expect(() => parseAiCostRange({ from: '2024-01-01', to: '2026-12-01' }, now)).toThrow(/400/);
    expect(() => parseAiCostRange({ from: 'yesterday' }, now)).toThrow(/YYYY-MM-DD/);
  });
});
