import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runErrorText } from '../../../../core/ai/agent/runErrorText';
import { AiBudgetExceededError } from '../../../../core/ai/usage/aiUsageMeter';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { configureAiUsageSequelizeForTests, insertAiUsage } from '../../../domain/ai/aiUsageRepository';
import { getAiUsageModel } from '../../../domain/ai/aiUsageSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { AgentRunTimeoutError } from '../../jobs/agentRunLimits';
import { cleanErrorText, describeAgentRunFailure } from '../agentRunFailure';
import { configureAgentRunsSequelizeForTests, startAgentRun, type AgentRunHandle } from '../agentRuns';
import { configureAgentRunViewForTests, listAgentRunsForAdmin, readAgentRunForAdmin } from '../agentRunView.service';
import { AgentStoppedError, configureAgentStopsSequelizeForTests } from '../agentStopGate';
import { DelegatedGrantRefusedError } from '../delegatedGrants.service';

/** #203 — an admin finds why a run failed, and never sees what was asked or answered. */

const AGENT = { key: 'platform.assistant', version: 1 };
let sequelize: Sequelize;

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  configureAgentStopsSequelizeForTests(sequelize);
  configureAiUsageSequelizeForTests(sequelize);
  configureAgentRunViewForTests({ sequelize, usernames: async (ids) => new Map(ids.filter((id) => Number(id) === 7).map(() => [7, 'sara'])) });
  await ensureRecordEventTables(sequelize);
  await getAiAgentRunModel(sequelize).sync();
  await getAgentStopModel(sequelize).sync();
  await getAiUsageModel(sequelize).sync();
});

afterEach(async () => {
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  configureAgentStopsSequelizeForTests(null);
  configureAiUsageSequelizeForTests(null);
  configureAgentRunViewForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

const usage = (runKey: string, over: Partial<Parameters<typeof insertAiUsage>[0]> = {}) => insertAiUsage({
  occurredAt: new Date(), userId: 7, roles: [], modelId: 'gpt', provider: 'openai', kind: 'chat', runKey, chatSessionId: null, audience: null,
  inputTokens: 100, outputTokens: 20, cachedInputTokens: 0, costMicros: 1500, currency: 'USD', ...over,
});

const failedCallOf = async (run: AgentRunHandle, padding = '') => {
  await run.publish({ type: 'tool_start', toolCallId: 'c1', name: 'run_operation', args: { operationId: 'shop.orders.create', arguments: { customer: 'SECRET-NAME', padding } }, activityTitle: 'SECRET-TITLE' });
  await run.publish({ type: 'tool_result', toolCallId: 'c1', result: { ok: false, summary: 'SECRET-SUMMARY', error: 'request_failed', data: { operationId: 'shop.orders.create', statusCode: 409, details: `SECRET-DETAILS${padding}` } } });
};

describe('#203 — runs for an admin', () => {
  it('tells the cause, the steps, the time and the cost of a failed background run, and nothing of its content', async () => {
    const run = await startAgentRun({ agent: AGENT, userId: 7, trigger: 'job', origin: 'schedule', grantId: 'g' });
    await usage(run.runId);
    await usage(run.runId, { modelId: 'fallback', costMicros: 500 });
    await failedCallOf(run);
    await run.publish({ type: 'tool_start', toolCallId: 'c2', name: 'read_file', args: { path: 'SECRET-PATH' } });
    await run.publish({ type: 'tool_result', toolCallId: 'c2', result: { ok: false, summary: 'SECRET', error: 'SECRET sentence about sara' } });
    await run.publish({ type: 'approval_request', approvalId: 'a', kind: 'api', subject: 'shop.orders.pay', detail: 'SECRET' });
    await run.publish({ type: 'approval_request', approvalId: 'b', kind: 'command', subject: 'rm SECRET' });
    await run.publish({ type: 'thinking', status: 'SECRET' });
    await run.publish({ type: 'done', text: 'SECRET' });
    await run.end('failed', 'openai: Incorrect API key provided: sk-SECRETSECRET (HTTP 401)');

    const { items } = await listAgentRunsForAdmin({ filter: 'problem' });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      runId: run.runId, status: 'failed', origin: 'schedule', ownerLabel: 'sara', failure: { code: 'model_auth' },
      cost: { modelCalls: 2, inputTokens: 200, outputTokens: 40, costMicros: 2000, currency: 'USD' },
    });
    const detail = await readAgentRunForAdmin(run.runId);
    expect(detail.steps.filter((step) => step.kind === 'tool')).toMatchObject([
      { tool: 'run_operation', operationId: 'shop.orders.create', ok: false, errorCode: 'request_failed', statusCode: 409 },
      { tool: 'read_file', operationId: null, ok: false, errorCode: null },
    ]);
    expect(detail.steps.filter((step) => step.kind === 'approval').map((step) => step.kind === 'approval' && step.operationId)).toEqual(['shop.orders.pay', null]);
    expect(detail.steps.filter((step) => step.kind === 'model')).toHaveLength(2);
    expect(detail.steps.at(-1)).toMatchObject({ kind: 'status', status: 'failed' });
    expect(JSON.stringify([items, detail])).not.toContain('SECRET');
  });

  it('keeps whether a step worked when its data is too big to store', async () => {
    const run = await startAgentRun({ agent: AGENT, userId: 7, trigger: 'job' });
    await failedCallOf(run, 'x'.repeat(70_000));
    await run.end('completed');
    const detail = await readAgentRunForAdmin(run.runId);
    expect(detail.steps[0]).toMatchObject({ operationId: 'shop.orders.create', ok: false, errorCode: 'request_failed' });
  });

  it('shows a run whose server went away as cut off, not as running', async () => {
    const run = await startAgentRun({ agent: AGENT, userId: 7, trigger: 'job' });
    expect((await listAgentRunsForAdmin({ filter: 'running' })).items).toHaveLength(1);
    await run.end('completed');
    const lastBeat = new Date(Date.now() - 120_000);
    await getAiAgentRunModel(sequelize).update({ status: 'running', endedAt: null, heartbeatAt: lastBeat }, { where: { runKey: run.runId } });
    expect((await listAgentRunsForAdmin({ filter: 'running' })).items).toEqual([]);
    expect((await listAgentRunsForAdmin({ filter: 'problem' })).items).toMatchObject([
      { status: 'interrupted', endedAt: lastBeat.toISOString(), failure: { code: 'interrupted' } },
    ]);
  });

  it('filters, pages and refuses wrong filters', async () => {
    const ids: string[] = [];
    for (const [userId, trigger] of [[7, 'chat'], [7, 'job'], [8, 'job']] as const) {
      const run = await startAgentRun({ agent: AGENT, userId, trigger });
      await run.end('completed');
      ids.push(run.runId);
    }
    const idsOf = async (query: Record<string, unknown>) => (await listAgentRunsForAdmin(query)).items.map((item) => item.runId);
    expect(await idsOf({})).toEqual([...ids].reverse());
    expect(await idsOf({ work: 'chat' })).toEqual([ids[0]]);
    expect(await idsOf({ userId: '7', work: 'background' })).toEqual([ids[1]]);
    expect(await listAgentRunsForAdmin({ pageSize: '2' })).toMatchObject({ hasMore: true });
    expect(await listAgentRunsForAdmin({ pageSize: '2', page: '2' })).toMatchObject({ hasMore: false, items: [{ runId: ids[0], origin: 'chat' }] });
    await getAiAgentRunModel(sequelize).update({ startedAt: new Date(Date.now() - 9 * 86_400_000) }, { where: { runKey: ids[0] } });
    expect(await idsOf({ work: 'chat' })).toEqual([]);
    expect(await idsOf({ work: 'chat', days: '30' })).toEqual([ids[0]]);
    await expect(listAgentRunsForAdmin({ filter: 'nope' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(listAgentRunsForAdmin({ days: '0' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(readAgentRunForAdmin('nope')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('#203 — the cause of a failed run', () => {
  const codeOf = (error: string, status: 'failed' | 'stopped' = 'failed') => describeAgentRunFailure({ status, error })?.code;
  const providerError = (statusCode: number, message = 'x') => Object.assign(new Error(message), { name: 'AI_APICallError', statusCode });

  it('knows the errors of the platform by their own classes', () => {
    expect(codeOf(new AgentRunTimeoutError(30).message)).toBe('timeout');
    expect(codeOf(new AiBudgetExceededError('r', 'day').message)).toBe('budget_spent');
    expect(codeOf(new AgentStoppedError().message, 'stopped')).toBe('admin_stopped');
    expect(codeOf(new DelegatedGrantRefusedError('revoked').message)).toBe('permission');
    expect(codeOf('AI is disabled in platform settings.')).toBe('ai_disabled');
    expect(describeAgentRunFailure({ status: 'failed', error: 'AI model "gpt-9" is not configured or enabled.' }))
      .toEqual({ code: 'model_missing', detail: 'AI model "gpt-9" is not configured or enabled.' });
    expect(describeAgentRunFailure({ status: 'stopped', error: null })).toBeNull();
  });

  it('knows a provider error by its HTTP status, also inside a retry', () => {
    expect(codeOf(runErrorText(providerError(401)))).toBe('model_auth');
    expect(codeOf(runErrorText(providerError(429)))).toBe('model_busy');
    expect(codeOf(runErrorText(Object.assign(new Error('Failed after 3 attempts.'), { lastError: providerError(503) })))).toBe('model_error');
    expect(codeOf(runErrorText(providerError(400)))).toBe('model_rejected');
    expect(codeOf('fetch failed')).toBe('model_unreachable');
    // An HttpError of the platform is no answer of a provider.
    expect(runErrorText(Object.assign(new Error('No access.'), { statusCode: 403 }))).toBe('No access.');
  });

  it('takes people\'s data and secrets out of the text', () => {
    const cleaned = cleanErrorText('Cannot insert "Sara Ahmadi" for sara@example.com, phone 0912 345 6789, \u0633\u0627\u0631\u0627 at https://user:pw@api.host.com/v1?token=abc Bearer abc.def (HTTP 500)');
    for (const secret of ['Sara', 'example.com', '6789', '\u0633', 'pw@', 'token', 'abc.def']) expect(cleaned).not.toContain(secret);
    expect(cleaned).toContain('https://api.host.com');
    expect(cleaned).toContain('(HTTP 500)');
  });
});
