import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { configureAgentRunsSequelizeForTests, updateWaitingAgentRunState } from '../../ai/agentRuns';
import { configureAgentStopsSequelizeForTests } from '../../ai/agentStopGate';
import { currentRunAttribution } from '../../../../core/ai/agent/runAttribution';
import { noteUntrustedContent, untrustedContentSources } from '../../../../core/ai/agent/untrustedContent';
import { executeAgentTaskForJob } from '../agentTaskJobExecutor';
import { AgentRunAbortedError, currentRunAbortSignal } from '../../../../core/ai/agent/runAbort';
import { AgentRunTimeoutError, endsWithSignal } from '../agentRunLimits';
import { backgroundRunRules, unusedOperationsReminder } from '../backgroundRunRules';
import { judgeBackgroundRun } from '../backgroundRunOutcome';
import { describeAgentRunFailure } from '../../ai/agentRunFailure';
import { getAgentOverrideModel } from '../../../domain/ai/agentOverrideSequelizeModels';
import { configureAgentOverridesSequelizeForTests } from '../../ai/agentOverrides.service';
import type { AgentTaskJobEnvelope } from '../../../domain/jobs/jobTypes';

const processAgentRun = vi.hoisted(() => vi.fn());
const agentSettings = vi.hoisted(() => ({ backgroundRunMaxMinutes: 30 }));
// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [], upsertUserAttributeValue: vi.fn() }));
vi.mock('../../../../core/ai/AiManager', () => ({ aiManager: { processAgentRun, getSettings: () => ({ agent: agentSettings }) } }));

const resolveAgentRunContext = vi.fn(async (..._args: unknown[]) => ({
  settings: {} as unknown,
  messages: [],
  cleanMessagesForIntent: [],
  effectiveMcpServers: [],
  runCapabilityScope: { packIds: ['appendo-files'], mcpServerIds: [] },
  enabledMcpServers: [{ id: 'mcp-1', name: 'MCP One' }],
  mcpAccessContext: undefined,
  autonomyTier: 'AUTOPILOT',
  persistedHistorySummary: undefined,
}));
vi.mock('../../ai/agent.service', () => ({
  AgentService: class {},
  resolveAgentRunContext: (...args: unknown[]) => resolveAgentRunContext(...args),
}));

const registerBuiltinCapabilityPacks = vi.fn((..._args: unknown[]) => undefined);
vi.mock('../../ai/mcp/builtin', () => ({
  registerBuiltinCapabilityPacks: (...args: unknown[]) => registerBuiltinCapabilityPacks(...args),
}));

const registerMcpTools = vi.fn(async (..._args: unknown[]) => ({ warnings: [] }));
const releaseMcpServers = vi.fn(async () => undefined);
const holdMcpServers = vi.fn((..._args: unknown[]) => releaseMcpServers);
vi.mock('../../ai/mcp/mcpToolAdapter', () => ({
  registerMcpTools: (...args: unknown[]) => registerMcpTools(...args),
  holdMcpServers: (...args: unknown[]) => holdMcpServers(...args),
}));

const chatSources = vi.hoisted(() => ({ known: [] as string[], add: vi.fn(async (_session: number, _user: number, _sources: readonly string[]) => undefined) }));
vi.mock('../../../domain/ai/chatHistoryRepository', () => ({
  listChatSessionUntrustedSources: async () => chatSources.known,
  addChatSessionUntrustedSources: chatSources.add,
  isCleanChatSession: async () => chatSources.known.length === 0,
}));

const openDelegatedGrant = vi.hoisted(() => vi.fn());
vi.mock('../../ai/delegatedGrants.service', () => ({ DELEGATED_GRANT_REFUSAL_MESSAGES: {},
  openDelegatedGrant,
  recordDelegatedGrantRefusal: vi.fn(async () => undefined),
  DelegatedGrantRefusedError: class extends Error {},
}));

let sequelize: Sequelize;

beforeEach(async () => {
  processAgentRun.mockReset();
  processAgentRun.mockResolvedValue({ text: 'done', modelId: 'mock-model', iterationCount: 3, traces: [] });
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getAiAgentRunModel(sequelize).sync();
  configureAgentStopsSequelizeForTests(sequelize);
  configureAgentOverridesSequelizeForTests(sequelize);
  await getAgentOverrideModel(sequelize).sync();
  await getAgentStopModel(sequelize).sync();
});

afterEach(async () => {
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  configureAgentStopsSequelizeForTests(null);
  configureAgentOverridesSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

const envelopeOf = (over: Partial<AgentTaskJobEnvelope> = {}): AgentTaskJobEnvelope => ({
  taskId: 'job-task-1',
  attemptId: 'job-attempt-1',
  actorUserId: 7,
  mode: 'agent',
  messages: [{ role: 'user', content: 'do the thing' }],
  executionProfile: 'agent_implement',
  ...over,
});

describe('untrusted content of a background run (#327 P3)', () => {
  it('starts untrusted when its instructions came from a chat that had read such content', async () => {
    await executeAgentTaskForJob(envelopeOf({ fromUntrustedChat: true }));
    expect(processAgentRun.mock.calls[0]![0].messages).toEqual([expect.objectContaining({ carriesAttachedFiles: true })]);
    await executeAgentTaskForJob(envelopeOf());
    expect(processAgentRun.mock.calls[1]![0].messages[0]).not.toHaveProperty('carriesAttachedFiles');
  });

  it('shares what was read with the chat it answers to, both ways', async () => {
    chatSources.known = ['fetch_url'];
    let atStart: readonly string[] = [];
    processAgentRun.mockImplementationOnce(async () => {
      atStart = [...untrustedContentSources()];
      noteUntrustedContent('run_operation');
      return { text: 'done', modelId: 'mock-model', iterationCount: 1, traces: [] };
    });
    try {
      await executeAgentTaskForJob(envelopeOf({ sessionId: 99 }));
    } finally {
      chatSources.known = [];
    }
    expect(atStart).toEqual(['fetch_url']);
    expect(chatSources.add).toHaveBeenCalledWith(99, 7, ['fetch_url', 'run_operation']);
  });
});

describe('V5 P11 § V5-21 / p-102 — executeAgentTaskForJob', () => {
  it('calls the REAL production entry point (aiManager.processAgentRun), passing taskId/attemptId through unchanged', async () => {
    const result = await executeAgentTaskForJob(envelopeOf({ useEngineeringPipeline: false }));

    expect(processAgentRun).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 'job-task-1',
      attemptId: 'job-attempt-1',
      mode: 'agent',
      executionProfile: 'agent_implement',
    }));
    expect(result).toMatchObject({ outcome: 'completed', taskId: 'job-task-1', attemptId: 'job-attempt-1', text: 'done' });
    expect(await getAiAgentRunModel(sequelize).findOne({ raw: true })).toMatchObject({ trigger: 'job', status: 'completed' });
  });

  it('resolves tool access through the shared resolver (p-102 fix) and wires capability packs + MCP tools into the run', async () => {
    await executeAgentTaskForJob(envelopeOf({
      actorUserId: 42, sessionId: 99, enabledCapabilityPackIds: ['appendo-files'], enabledMcpServerIds: ['mcp-1'],
    }));

    expect(resolveAgentRunContext).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 99, enabledCapabilityPackIds: ['appendo-files'], enabledMcpServerIds: ['mcp-1'] }),
      42,
      undefined,
    );

    const call = processAgentRun.mock.calls.at(-1)?.[0];
    expect(call.enabledCapabilityPackIds).toEqual(['appendo-files']);
    expect(call.prepareRegistry).toBeTypeOf('function');

    const registry = { withdraw: vi.fn() };
    await call.prepareRegistry(registry);
    expect(registerBuiltinCapabilityPacks).toHaveBeenCalledWith(registry, ['appendo-files']);
    // #203 — nobody is there: the run is told so, and gets no tool that needs a user in the chat.
    expect(registry.withdraw).toHaveBeenCalledWith(['propose_background_task', 'offer_form', 'ask_clarifying_question']);
    expect(call.runCultureBlock).toContain(backgroundRunRules(envelopeOf().title));
    expect(registerMcpTools).toHaveBeenCalled();

    expect(holdMcpServers).toHaveBeenCalledWith(['mcp-1']);
    expect(releaseMcpServers).toHaveBeenCalled();
  });
});

describe('#243 — a background task that needs the user\'s approval', () => {
  const pause = {
    messages: [{ role: 'user', content: 'do the thing' }],
    approvals: [{ approvalId: 'ap-1', call: { id: 'c1', name: 'run_command', args: {} }, ask: { kind: 'command', subject: 'npm test' } }],
    drafts: [],
    untrustedSources: ['get_job'],
    iteration: 2,
  };
  const pausedResult = { text: '', modelId: 'mock-model', iterationCount: 2, traces: [], paused: pause };

  it('gives the run its user, so a gated call asks instead of being refused', async () => {
    await executeAgentTaskForJob(envelopeOf());
    expect(processAgentRun).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 7 }));
  });

  it('is reminded of the operations it was allowed and did not use', () => {
    expect(unusedOperationsReminder(['a.read', 'a.save'], new Set(['a.read']))).toContain('Not used, or not with success: a.save.');
    expect(unusedOperationsReminder(['a.read'], new Set(['a.read']))).toBeNull();
  });

  it('waits with its state saved, instead of ending as completed', async () => {
    processAgentRun.mockResolvedValueOnce(pausedResult);
    const result = await executeAgentTaskForJob(envelopeOf({ title: 'My task' }));

    const row = await getAiAgentRunModel(sequelize).findOne({ raw: true });
    expect(row).toMatchObject({ status: 'waiting_approval', endedAt: null });
    expect(result).toMatchObject({ outcome: 'waiting_approval', runId: row!.runKey });
    expect(JSON.parse(String(row!.resumeState))).toMatchObject({
      pause: { iteration: 2, untrustedSources: ['get_job'] },
      decisions: {},
      agentTask: { taskId: 'job-task-1', actorUserId: 7, title: 'My task' },
    });
  });

  it('goes on under the same run with the decisions, and can wait again', async () => {
    processAgentRun.mockResolvedValueOnce(pausedResult);
    const waiting = await executeAgentTaskForJob(envelopeOf());
    await updateWaitingAgentRunState(waiting.runId, (json) => JSON.stringify({ ...JSON.parse(json), decisions: { 'ap-1': 'approved' } }));

    processAgentRun.mockResolvedValueOnce({ ...pausedResult, paused: { ...pause, iteration: 4 } });
    const again = await executeAgentTaskForJob(envelopeOf({ attemptId: 'job-attempt-2', resumeRunId: waiting.runId }));
    expect(processAgentRun).toHaveBeenLastCalledWith(expect.objectContaining({
      messages: pause.messages,
      resume: expect.objectContaining({ iteration: 2, decisions: { 'ap-1': 'approved' } }),
    }));
    expect(again).toMatchObject({ outcome: 'waiting_approval', runId: waiting.runId });
    const row = await getAiAgentRunModel(sequelize).findOne({ raw: true });
    const saved = JSON.parse(String(row!.resumeState));
    expect(saved).toMatchObject({ pause: { iteration: 4 }, decisions: {} });
    expect(saved.agentTask.resumeRunId).toBeUndefined();

    const done = await executeAgentTaskForJob(envelopeOf({ attemptId: 'job-attempt-3', resumeRunId: waiting.runId }));
    expect(done).toMatchObject({ outcome: 'completed', runId: waiting.runId, text: 'done' });
    expect(await getAiAgentRunModel(sequelize).findAll({ raw: true })).toEqual([expect.objectContaining({ status: 'completed' })]);
  });

  it('runs nothing when the run no longer waits (stopped, or already resumed)', async () => {
    processAgentRun.mockResolvedValueOnce(pausedResult);
    const waiting = await executeAgentTaskForJob(envelopeOf());
    await getAiAgentRunModel(sequelize).update({ status: 'stopped' }, { where: { runKey: waiting.runId } });
    processAgentRun.mockClear();
    const result = await executeAgentTaskForJob(envelopeOf({ resumeRunId: waiting.runId }));
    expect(result).toMatchObject({ outcome: 'not_waiting', runId: waiting.runId });
    expect(processAgentRun).not.toHaveBeenCalled();
  });
});

describe('#243 — a background task with a grant', () => {
  it('runs under it, and hands no other tool the user\'s access', async () => {
    openDelegatedGrant.mockResolvedValueOnce({ grant: { operations: [] } });
    let grantId: string | undefined;
    processAgentRun.mockImplementationOnce(async (input: Record<string, unknown>) => {
      grantId = currentRunAttribution()?.grantId;
      expect(input.docAccessPrincipal).toBeUndefined();
      return { text: 'done', modelId: 'm', iterationCount: 1, traces: [] };
    });
    await executeAgentTaskForJob(envelopeOf({ grantId: 'g-1' }));
    expect(grantId).toBe('g-1');
    expect(openDelegatedGrant).toHaveBeenCalledWith('g-1', { ownerUserId: 7, subjectKind: 'agent_task', subjectId: 'job-task-1' });
  });

  it('does not start when the grant has ended', async () => {
    openDelegatedGrant.mockRejectedValueOnce(new Error('The user took back their permission for this work.'));
    processAgentRun.mockClear();
    await expect(executeAgentTaskForJob(envelopeOf({ grantId: 'g-1' }))).rejects.toThrow('took back');
    expect(processAgentRun).not.toHaveBeenCalled();
    expect(await getAiAgentRunModel(sequelize).findOne({ raw: true })).toMatchObject({ status: 'failed' });
  });
});

describe('#203 — a background run that fails before it begins', () => {
  it('has a record with the reason and what started it', async () => {
    resolveAgentRunContext.mockRejectedValueOnce(new Error('AI is disabled in platform settings.'));
    await expect(executeAgentTaskForJob(envelopeOf({ scheduled: { actionId: 'a', timeZone: 'UTC' } }))).rejects.toThrow('disabled');
    expect(await getAiAgentRunModel(sequelize).findOne({ raw: true })).toMatchObject({ status: 'failed', error: 'AI is disabled in platform settings.' });
    const created = await getRecordEventModel(sequelize).findOne({ where: { eventKind: 'created' } });
    expect(JSON.parse(created!.payload!)).toMatchObject({ origin: 'schedule' });
  });
});

describe('#203 — the time limit of a background run', () => {
  afterEach(() => { agentSettings.backgroundRunMaxMinutes = 30; });

  it('ends a run that hears the signal, as failed and with the reason', async () => {
    agentSettings.backgroundRunMaxMinutes = 0.001;
    processAgentRun.mockImplementationOnce(async () => {
      const signal = currentRunAbortSignal()!;
      await new Promise((_, reject) => { signal.addEventListener('abort', () => reject(new AgentRunAbortedError())); });
    });
    await expect(executeAgentTaskForJob(envelopeOf())).rejects.toBeInstanceOf(AgentRunTimeoutError);
    expect(await getAiAgentRunModel(sequelize).findOne({ raw: true })).toMatchObject({ status: 'failed', error: expect.stringContaining('took longer') });
    expect(releaseMcpServers).toHaveBeenCalled();
  });

  it('leaves work behind that never ends, and passes on work that ends in time', async () => {
    const fired = AbortSignal.abort();
    await expect(endsWithSignal(new Promise(() => undefined), fired, 20)).rejects.toBeInstanceOf(AgentRunAbortedError);
    await expect(endsWithSignal(Promise.resolve('late'), fired, 20)).resolves.toBe('late');
    await expect(endsWithSignal(Promise.resolve('ok'), new AbortController().signal, 20)).resolves.toBe('ok');
  });
});

describe('#203 — done means done', () => {
  const READ = 'demo.orders.list';
  const SAVE = 'demo.orders.save';
  const grantOf = () => ({ grant: { operations: [READ, SAVE].map((operationId) => ({ operationId, contract: { risk: operationId === READ ? 'read' : 'write' } })) } });
  type Say = (event: Record<string, unknown>) => void;
  const calls = (onEvent: Say, ...tries: Array<[string, boolean]>) => tries.forEach(([operationId, ok], index) => {
    onEvent({ type: 'tool_start', toolCallId: `t${index}`, name: 'run_operation', args: { operationId } });
    onEvent({ type: 'tool_result', toolCallId: `t${index}`, result: { ok, summary: '' } });
  });
  const runWith = (tries: Array<[string, boolean]>, over: Record<string, unknown> = {}) => {
    openDelegatedGrant.mockResolvedValueOnce(grantOf());
    processAgentRun.mockImplementationOnce(async ({ onEvent }: { onEvent: Say }) => {
      calls(onEvent, ...tries);
      return { text: 'I saved it.', modelId: 'm', iterationCount: 1, traces: [], ...over };
    });
    return executeAgentTaskForJob(envelopeOf({ grantId: 'g-1' }));
  };

  it('ends as failed when the model says it is done and the operations do not', async () => {
    await expect(runWith([])).rejects.toMatchObject({ reason: 'nothing_ran', text: 'I saved it.' });
    await expect(runWith([[READ, true], [SAVE, false]])).rejects.toMatchObject({ reason: 'change_failed' });
    await expect(runWith([[READ, true], [SAVE, true]], { unfinished: 'limit' })).rejects.toMatchObject({ reason: 'step_limit' });
    await expect(runWith([], { unfinished: 'budget' })).rejects.toMatchObject({ reason: 'budget_spent' });
    const rows = await getAiAgentRunModel(sequelize).findAll({ raw: true });
    expect(rows.map((row) => [row.status, describeAgentRunFailure({ status: 'failed', error: row.error })?.code])).toEqual([
      ['failed', 'nothing_ran'], ['failed', 'change_failed'], ['failed', 'step_limit'], ['failed', 'budget_spent'],
    ]);
  });

  it('says so when nothing was changed, and is plainly done after a change that went through', async () => {
    expect(await runWith([[READ, true]])).toMatchObject({ outcome: 'completed', note: 'no_change' });
    const done = await runWith([[READ, true], [SAVE, false], [SAVE, true]]);
    expect(done.outcome).toBe('completed');
    expect(done.note).toBeUndefined();
  });

  it('counts what was done before the approval, and a refusal by the user as an answer', async () => {
    const waitThen = async (decision: string, after: Array<[string, boolean]>) => {
      const waiting = await runWith([[READ, true]], {
        paused: { messages: [], approvals: [{ approvalId: 'ap', call: { id: 'c', name: 'run_operation', args: { operationId: SAVE } }, ask: {} }], drafts: [], untrustedSources: [], iteration: 1 },
      });
      await updateWaitingAgentRunState(waiting.runId, (json) => JSON.stringify({ ...JSON.parse(json), decisions: { ap: decision } }));
      openDelegatedGrant.mockResolvedValueOnce(grantOf());
      processAgentRun.mockImplementationOnce(async ({ onEvent }: { onEvent: Say }) => {
        calls(onEvent, ...after);
        return { text: 'ok', modelId: 'm', iterationCount: 2, traces: [] };
      });
      return executeAgentTaskForJob(envelopeOf({ grantId: 'g-1', resumeRunId: waiting.runId }));
    };
    expect((await waitThen('approved', [[SAVE, true]])).note).toBeUndefined();
    expect((await waitThen('denied', [])).note).toBe('no_change');
    await expect(waitThen('approved', [[SAVE, false]])).rejects.toMatchObject({ reason: 'change_failed' });
  });

  it('one change that failed beside one that went through is said, not hidden', () => {
    const write = (operationId: string) => ({ operationId, risk: 'write' as const });
    const ok = { done: 1, lastFailed: false, declined: false };
    expect(judgeBackgroundRun([write('a'), write('b')], { a: ok, b: { done: 0, lastFailed: true, declined: false } })).toEqual({ done: true, note: 'some_failed' });
    expect(judgeBackgroundRun([], {})).toEqual({ done: true });
  });
});
