import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AiBudgetExceededError,
  currentAiUsageContext,
  isAiBudgetExceededError,
  setAiUsageSink,
} from '../../../../core/ai/usage/aiUsageMeter';
import { DEFAULT_AI_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { DEFAULT_AI_BUDGET_RULES, type AiBudgetRule } from '../../../../shared/api/contracts/ai/aiCost';
import type { AiModelEntry, AiSettings } from '../../../../shared/api/contracts/ai/types';
import * as repository from '../../../domain/ai/aiUsageRepository';
import { getAiUsageModel } from '../../../domain/ai/aiUsageSequelizeModels';
import { draftTaskUsageKind } from '../localModels/structuredDraft';
import { createAiCostService } from '../aiCost.service';
import { recordImageUsage } from '../../../../core/ai/usage/imageUsage';
import { createAiUsageLedger, type AiUsageLedgerDeps } from '../aiUsageLedger.service';
import { sweepAiUsageRetentionOnce } from '../aiUsageRetentionSweep';

/**
 * #31 decision 28 — the usage ledger (`base_ai_usage`), budgets and the cost summary, on an
 * in-memory SQLite database; and the polite stop of an agent run whose budget is spent.
 */

const orchestratorRun = vi.fn();
// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [] }));
vi.mock('../../../../core/ai/agent/AgentOrchestrator', () => ({
  AgentOrchestrator: class {
    async run(...args: unknown[]) {
      return orchestratorRun(...args);
    }
  },
}));

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };
const pricedModel: AiModelEntry = {
  id: 'gpt-priced', name: 'GPT priced', provider: 'openai', modelId: 'gpt-x', enabled: true, capabilities: caps,
  pricing: { inputPerMillion: 2, cachedInputPerMillion: 0.5, outputPerMillion: 8, currency: 'USD' },
};
const freeModel: AiModelEntry = { id: 'local-free', name: 'Local', provider: 'ollama', modelId: 'qwen', enabled: true, capabilities: caps };

const settingsWith = (budgets: AiBudgetRule[] = []): AiSettings => ({
  ...DEFAULT_AI_SETTINGS,
  enabled: true,
  defaultModelId: pricedModel.id,
  providers: [{ provider: 'openai', apiKey: 'k' }],
  models: [pricedModel, freeModel],
  ...(budgets.length > 0 ? { budgets } : {}),
});

const NOW = new Date('2026-12-16T10:00:00.000Z'); // a Wednesday

let sequelize: Sequelize;

const event = (overrides: Partial<Parameters<ReturnType<typeof createAiUsageLedger>['record']>[0]> = {}) => ({
  modelId: pricedModel.id,
  provider: 'openai' as const,
  inputTokens: 1_000_000,
  outputTokens: 100_000,
  cachedInputTokens: 400_000,
  context: { userId: 7, kind: 'coding', runKey: 'run-a' },
  occurredAt: NOW,
  ...overrides,
});

type Harness = { deps: AiUsageLedgerDeps; notifications: Array<{ title: string; body: string; metadata: Record<string, unknown> }> };

const harness = (budgets: AiBudgetRule[] = [], overrides: Partial<AiUsageLedgerDeps> = {}): Harness => {
  const notifications: Harness['notifications'] = [];
  const deps: AiUsageLedgerDeps = {
    settings: () => settingsWith(budgets),
    requestAuth: () => undefined,
    requestRun: () => ({}),
    rolesOf: async (userId) => (userId === 7 ? ['EDITOR'] : userId === 8 ? ['EDITOR', 'ADMIN'] : []),
    insert: repository.insertAiUsage,
    sumSpend: repository.sumAiSpendSince,
    wasNotified: async (budgetKey) => notifications.some((item) => item.metadata.budgetKey === budgetKey),
    notifyAdmins: async ({ textFor, metadata }) => { notifications.push({ ...await textFor(1), metadata }); },
    userLabel: async (userId) => `user${userId}`,
    now: () => NOW,
    ...overrides,
  };
  return { deps, notifications };
};

beforeEach(async () => {
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  repository.configureAiUsageSequelizeForTests(sequelize);
  await getAiUsageModel(sequelize).sync();
  orchestratorRun.mockReset();
});

afterEach(async () => {
  setAiUsageSink(null);
  repository.configureAiUsageSequelizeForTests(null);
  await sequelize.close();
});

const rows = async () => (await getAiUsageModel(sequelize).findAll({ order: [['id', 'ASC']], raw: true })) as unknown as Array<Record<string, unknown>>;

describe('ledger rows', () => {
  it('writes one row per call with the user, roles, kind, run, tokens and the cost from the model price', async () => {
    const ledger = createAiUsageLedger(harness().deps);
    await ledger.record(event());

    const [row] = await rows();
    // 600k uncached × 2 + 400k cached × 0.5 + 100k output × 8 = 1.2 + 0.2 + 0.8 = 2.2 USD
    expect(row).toMatchObject({
      userId: 7,
      roles: ',EDITOR,',
      modelId: 'gpt-priced',
      provider: 'openai',
      kind: 'coding',
      runKey: 'run-a',
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      cachedInputTokens: 400_000,
      currency: 'USD',
    });
    expect(Number(row!.costMicros)).toBe(2_200_000);
  });

  it('a model without a price costs 0; a call without a kind is "other"; the caller comes from the request', async () => {
    const { deps } = harness([], { requestAuth: () => ({ userId: 12, roles: ['STAFF'] }), requestRun: () => ({ runKey: 'run-http', chatSessionId: 5 }) });
    const ledger = createAiUsageLedger(deps);
    await ledger.record(event({ modelId: freeModel.id, provider: 'ollama', context: {} }));

    const [row] = await rows();
    expect(row).toMatchObject({ userId: 12, roles: ',STAFF,', kind: 'other', runKey: 'run-http', chatSessionId: 5, currency: 'USD' });
    expect(Number(row!.costMicros)).toBe(0);
  });

  it('a failing write is logged and never thrown', async () => {
    const ledger = createAiUsageLedger(harness([], { insert: async () => { throw new Error('database down'); } }).deps);
    await expect(ledger.record(event())).resolves.toBeUndefined();
  });

  it('draft tasks are their own kind; database enrichment is "enrichment"', () => {
    expect(draftTaskUsageKind('server-function')).toBe('draft:server-function');
    expect(draftTaskUsageKind('db-enrichment-columns')).toBe('enrichment');
  });

  it('the retention sweep deletes rows older than 400 days', async () => {
    const ledger = createAiUsageLedger(harness().deps);
    await ledger.record(event({ occurredAt: new Date('2025-01-01T00:00:00.000Z') }));
    await ledger.record(event());
    expect(await sweepAiUsageRetentionOnce(NOW)).toBe(1);
    expect(await rows()).toHaveLength(1);
  });
});

describe('budgets', () => {
  const userDay: AiBudgetRule = { id: 'alice-day', scope: 'user', target: '7', period: 'day', limitMicros: 2_000_000 };
  const editorsWeek: AiBudgetRule = { id: 'editors-week', scope: 'role', target: 'EDITOR', period: 'week', limitMicros: 4_000_000 };

  it('lets a call through under the limit and refuses it once the user spent the day budget', async () => {
    const { deps } = harness([userDay]);
    const ledger = createAiUsageLedger(deps);
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 })).resolves.toBeUndefined();

    await ledger.record(event()); // 2.2 USD
    const error = await ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiBudgetExceededError);
    expect(error).toMatchObject({ ruleId: 'alice-day', period: 'day', code: 'AI_BUDGET_SPENT' });

    // Another user is not affected; a call with no user has no budget.
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 9 })).resolves.toBeUndefined();
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, {})).resolves.toBeUndefined();
  });

  it('without saved budgets each user has the default day budget; an empty saved list is a choice (#327 P7)', async () => {
    const everyUser = DEFAULT_AI_BUDGET_RULES[0]!;
    const target = { modelId: pricedModel.id, provider: 'openai' as const };
    const { deps, notifications } = harness([], { sumSpend: async (scope) => ('userId' in scope && scope.userId === 7 ? everyUser.limitMicros : 0) });
    const ledger = createAiUsageLedger(deps);
    await expect(ledger.checkBudget(target, { userId: 7 })).rejects.toBeInstanceOf(AiBudgetExceededError);
    await expect(ledger.checkBudget(target, { userId: 8 })).resolves.toBeUndefined();
    expect(notifications[0]).toMatchObject({ title: 'AI budget spent: user user7', metadata: { target: '7' } });

    const chosenNone = createAiUsageLedger({ ...deps, settings: () => ({ ...settingsWith(), budgets: [] }) });
    await expect(chosenNone.checkBudget(target, { userId: 7 })).resolves.toBeUndefined();
  });

  it('an image call is metered, also when the provider reports no tokens (#327 P7)', async () => {
    const ledger = createAiUsageLedger(harness().deps);
    setAiUsageSink(ledger);
    const target = { modelId: pricedModel.id, provider: 'openai' as const };
    recordImageUsage(target, { usage: { input_tokens: 50, output_tokens: 1_000 } });
    recordImageUsage(target, { data: [] });
    await vi.waitFor(async () => expect(await rows()).toHaveLength(2));
    const saved = await rows();
    expect(saved.map((row) => row.kind)).toEqual(['image', 'image']);
    expect(saved.every((row) => Number(row.costMicros) > 0)).toBe(true);
  });

  it('spend before the current period does not count', async () => {
    const ledger = createAiUsageLedger(harness([userDay]).deps);
    await ledger.record(event({ occurredAt: new Date('2026-12-15T23:00:00.000Z') }));
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 })).resolves.toBeUndefined();
  });

  it('a role budget sums every user with the role this week (from Monday), admins included', async () => {
    const ledger = createAiUsageLedger(harness([editorsWeek]).deps);
    await ledger.record(event({ occurredAt: new Date('2026-12-14T08:00:00.000Z') })); // Monday, user 7
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 8 })).resolves.toBeUndefined();
    await ledger.record(event({ context: { userId: 8, kind: 'chat' } })); // user 8 (EDITOR + ADMIN)

    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 8 })).rejects.toBeInstanceOf(AiBudgetExceededError);
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 })).rejects.toBeInstanceOf(AiBudgetExceededError);
  });

  it('a month budget starts on the 1st', async () => {
    const monthRule: AiBudgetRule = { id: 'alice-month', scope: 'user', target: '7', period: 'month', limitMicros: 3_000_000 };
    const ledger = createAiUsageLedger(harness([monthRule]).deps);
    await ledger.record(event({ occurredAt: new Date('2026-11-30T12:00:00.000Z') }));
    await ledger.record(event({ occurredAt: new Date('2026-12-01T00:00:00.000Z') }));
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 })).resolves.toBeUndefined();
    await ledger.record(event());
    await expect(ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 })).rejects.toBeInstanceOf(AiBudgetExceededError);
  });

  it('admins are notified once per rule and period', async () => {
    let now = NOW;
    const { deps, notifications } = harness([userDay], { now: () => now });
    const ledger = createAiUsageLedger(deps);
    await ledger.record(event());

    for (let attempt = 0; attempt < 3; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      await ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 }).catch(() => undefined);
    }
    // A second server (fresh in-memory state) finds the stored notification.
    await createAiUsageLedger(deps).checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 }).catch(() => undefined);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.title).toBe('AI budget spent: user user7');
    expect(notifications[0]!.body).toContain('The daily AI budget of 2 USD is spent (2.2 USD since 2026-12-16)');
    expect(notifications[0]!.metadata).toMatchObject({ ruleId: 'alice-day', budgetKey: 'alice-day:day:2026-12-16' });

    // The next day is a new period: spend there again, and admins are told again.
    now = new Date('2026-12-17T09:00:00.000Z');
    await ledger.record(event({ occurredAt: now }));
    await ledger.checkBudget({ modelId: pricedModel.id, provider: 'openai' }, { userId: 7 }).catch(() => undefined);
    expect(notifications).toHaveLength(2);
    expect(notifications[1]!.metadata.budgetKey).toBe('alice-day:day:2026-12-17');
  });
});

describe('agent run with a spent budget', () => {
  it('Ask runs are kind chat; a spent budget ends the run with a polite reply in the run language', async () => {
    const { aiManager } = await import('../../../../core/ai/AiManager');
    aiManager.reloadFromSettings(settingsWith());

    orchestratorRun.mockImplementation(async () => ({ text: JSON.stringify(currentAiUsageContext()), iterationCount: 1, traces: [] }));
    const ask = await aiManager.processAgentRun({
      mode: 'ask', executionProfile: 'ask_lookup', actorUserId: 7, messages: [{ role: 'user', content: 'hello' }],
    });
    expect(JSON.parse(ask.text)).toMatchObject({ userId: 7, kind: 'chat' });

    // The orchestrator's next model call is refused mid-run.
    orchestratorRun.mockImplementation(async () => { throw new AiBudgetExceededError('alice-day', 'day'); });
    const deltas: string[] = [];
    const stopped = await aiManager.processAgentRun({
      mode: 'agent',
      actorUserId: 7,
      cultureId: 'ir',
      messages: [{ role: 'user', content: 'build it' }],
      executionProfile: 'agent_lookup',
      onEvent: (streamEvent) => {
        if (streamEvent.type === 'text_delta') deltas.push(streamEvent.text);
      },
    });
    expect(stopped.text).toContain('بودجه');
    expect(deltas.join('')).toBe(stopped.text);

    const english = await aiManager.processAgentRun({
      mode: 'agent', executionProfile: 'agent_lookup', actorUserId: 7, messages: [{ role: 'user', content: 'x' }],
    });
    expect(english.text).toMatch(/budget/i);
    const arabic = await aiManager.processAgentRun({
      mode: 'agent', executionProfile: 'agent_lookup', actorUserId: 7, cultureId: 'iq', messages: [{ role: 'user', content: 'x' }],
    });
    expect(arabic.text).toContain('ميزانية');
    expect(isAiBudgetExceededError(new AiBudgetExceededError('r', 'day'))).toBe(true);
  });
});

describe('cost summary', () => {
  it('totals the range by user, role, model and kind, with the top runs and "no price" models', async () => {
    const ledger = createAiUsageLedger(harness().deps);
    await ledger.record(event());
    await ledger.record(event({ context: { userId: 8, kind: 'chat', runKey: 'run-b' }, outputTokens: 0, inputTokens: 100_000, cachedInputTokens: 0 }));
    await ledger.record(event({ modelId: freeModel.id, provider: 'ollama', context: { userId: 8, kind: 'embedding' } }));
    await ledger.record(event({ occurredAt: new Date('2026-10-01T00:00:00.000Z') })); // outside the range

    const service = createAiCostService({
      settings: () => settingsWith(),
      usernames: async (ids) => new Map(ids.map((id) => [id, `user${id}`])),
      rolesOf: async () => ['EDITOR'],
      now: () => NOW,
    });
    const summary = await service.summary({ from: '2026-12-01', to: '2026-12-16' });

    expect(summary).toMatchObject({ from: '2026-12-01', to: '2026-12-16', currency: 'USD' });
    expect(summary.totals).toMatchObject({ calls: 3, costMicros: 2_200_000 + 200_000 });
    expect(summary.byUser.map((row) => [row.key, row.label, row.costMicros])).toEqual([['7', 'user7', 2_200_000], ['8', 'user8', 200_000]]);
    expect(summary.byRole.map((row) => [row.key, row.calls])).toEqual([['EDITOR', 3], ['ADMIN', 2]]);
    expect(summary.byModel.map((row) => [row.key, row.priced])).toEqual([['gpt-priced', true], ['local-free', false]]);
    expect(summary.byKind.map((row) => row.key)).toEqual(['coding', 'chat', 'embedding']);
    expect(summary.topRuns.map((run) => [run.runKey, run.userLabel])).toEqual([['run-a', 'user7'], ['run-b', 'user8']]);

    const mine = await createAiCostService({
      settings: () => settingsWith([{ id: 'editors-week', scope: 'role', target: 'EDITOR', period: 'week', limitMicros: 9_000_000 }]),
      usernames: async () => new Map(),
      rolesOf: async () => ['EDITOR'],
      now: () => NOW,
    }).myUsage(8, {});
    expect(mine.totals).toMatchObject({ calls: 2, costMicros: 200_000 });
    expect(mine.budgets).toEqual([{ period: 'week', scope: 'role', limitMicros: 9_000_000, spentMicros: 2_400_000 }]);
  });
});
