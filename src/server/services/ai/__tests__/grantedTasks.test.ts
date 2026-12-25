import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';
import type { ToolExecutionContext } from '../../../../core/ai/agent/types';
import { normalizeAgentStreamEvent } from '../../../../shared/api/contracts/ai/agentValidators';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getDelegatedGrantModel } from '../../../domain/ai/delegatedGrantSequelizeModels';
import { apiCatalogRepository } from '../../../domain/api-catalog/apiCatalogRepository';
import * as marks from '../../../domain/client-context/assistantDispatchMark';
import * as jobs from '../../../domain/jobs/jobRepository';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { operationRegistry, type OperationDefinition } from '../../api-catalog/operationRegistry';
import type { OperationExecutor } from '../../api-catalog/operationExecutor';
import { configureAgentRunsSequelizeForTests } from '../agentRuns';
import { configureDelegatedGrantsSequelizeForTests, listOwnDelegatedGrants, runMayWriteUnasked } from '../delegatedGrants.service';
import { executeProposeBackgroundTask, proposedOperations } from '../mcp/builtin/backgroundTaskTools';

const CLEAN_CHAT = vi.hoisted(() => 5);
vi.mock('../../../domain/ai/chatHistoryRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/ai/chatHistoryRepository')>()),
  isCleanChatSession: async (sessionId: number) => sessionId === CLEAN_CHAT,
}));
let caller = { userId: 7, roles: ['CLERK'] };
vi.mock('../../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../middleware/auth.middleware')>()),
  requireAuth: (req: { auth?: unknown }, _res: unknown, next: () => void) => { req.auth = { ...caller, email: 'u@example.test' }; next(); },
}));
vi.mock('../../../domain/users/userQueryHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/users/userQueryHelpers')>()),
  loadUsernameMap: async () => new Map([[7, 'ali']]),
}));
const { listOwnBackgroundTasks, stopOwnBackgroundTask } = await import('../myBackgroundTasks.service');
const { mountMyGrantsRoutes } = await import('../../../routes/my-grants.routes');

/** #243 — the assistant proposes, the user starts: card, own list, renew, revoke. */

const op = (id: string, risk: OperationDefinition['risk']): OperationDefinition => ({
  id,
  catalogId: id.split('.')[0]!,
  routes: [{ method: risk === 'read' ? 'GET' : 'POST', path: `/api/${id}` }],
  summary: 's', purpose: 'p', titleKey: `title.${id}`, examplesKey: 'e',
  input: { type: 'object', properties: { to: { type: 'string', description: 'To.' }, text: { type: 'string', description: 'Text.' } }, additionalProperties: false },
  risk,
});
const OPS = [op('task-demo.orders.list', 'read'), op('task-demo.orders.note', 'write'), op('task-demo.orders.wipe', 'sensitive'), op('core.myGrants.renew', 'write')];
const executor = { visibleOperations: async () => OPS.map((operation) => ({ operation, risk: operation.risk })) } as unknown as OperationExecutor;
const PROPOSAL = '6f1d2c3b-4a59-4687-9a0b-1c2d3e4f5a6b';
const body = (over = {}) => ({
  proposalId: PROPOSAL,
  title: 'Weekly orders',
  instructions: 'Read the orders and leave a note.',
  operations: [{ operationId: 'task-demo.orders.list' }, { operationId: 'task-demo.orders.note', preApproval: { fixed: { to: 'sara' }, free: { text: 200 } } }],
  ...over,
});

let sequelize: Sequelize;
let server: Server;
let base: string;
const enqueue = vi.spyOn(jobs, 'enqueueAgentTaskJob');

const call = async (method: string, path: string, json?: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json' }, ...(json === undefined ? {} : { body: JSON.stringify(json) }),
  });
  return { status: response.status, body: await response.json() as Record<string, any> };
};

beforeEach(async () => {
  caller = { userId: 7, roles: ['CLERK'] };
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureRecordEventSequelizeForTests(sequelize);
  configureDelegatedGrantsSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getDelegatedGrantModel(sequelize).sync();
  await getAiAgentRunModel(sequelize).sync();
  vi.spyOn(operationRegistry, 'get').mockImplementation((id) => OPS.find((item) => item.id === id));
  vi.spyOn(apiCatalogRepository, 'listOverrides').mockResolvedValue(new Map());
  enqueue.mockReset().mockResolvedValue(31);
  const app = express();
  app.use(express.json());
  mountMyGrantsRoutes(app, { executor: async () => executor });
  server = app.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  vi.mocked(operationRegistry.get).mockRestore();
  vi.mocked(apiCatalogRepository.listOverrides).mockRestore();
  configureRecordEventSequelizeForTests(null);
  configureDelegatedGrantsSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

describe('the user starts a proposed task', () => {
  it('saves the grant for them and starts the task under it, once', async () => {
    const started = await call('POST', '/api/ai/my-grants', body({ ownerUserId: 1 }));
    expect(started.status).toBe(400);
    const ok = await call('POST', '/api/ai/my-grants', body());
    expect(ok.status).toBe(201);
    const [grant] = await listOwnDelegatedGrants(7);
    expect(grant).toMatchObject({ subjectKind: 'agent_task', subjectId: PROPOSAL, maxRisk: 'write', createdVia: 'chat' });
    expect(new Date(grant!.expiresAt).getTime() - Date.now()).toBeLessThan(7 * 86_400_000 + 1000);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ taskId: PROPOSAL, grantId: grant!.id, actorUserId: 7 }));
    expect((await call('POST', '/api/ai/my-grants', body())).status).toBe(409);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('is refused for the assistant itself, for what runs only with the user, and for grants', async () => {
    expect((await call('POST', '/api/ai/my-grants', body({ operations: [{ operationId: 'task-demo.orders.wipe' }] }))).status).toBe(400);
    expect((await call('POST', '/api/ai/my-grants', body({ operations: [{ operationId: 'core.myGrants.renew' }] }))).status).toBe(400);
    expect((await call('POST', '/api/ai/my-grants', body({ operations: [{ operationId: 'task-demo.hidden' }] }))).status).toBe(400);
    const mark = vi.spyOn(marks, 'readAssistantDispatchMark').mockReturnValue({ runId: 'r' });
    expect((await call('POST', '/api/ai/my-grants', body())).status).toBe(403);
    expect((await call('GET', '/api/ai/my-grants')).status).toBe(200);
    mark.mockReturnValue({ runId: 'r', grantId: 'g' });
    expect((await call('GET', '/api/ai/my-grants')).status).toBe(403);
    mark.mockRestore();
    expect(await listOwnDelegatedGrants(7)).toEqual([]);
  });

  it('starts it as untrusted unless its chat is known to have read nothing from outside (#327 P3)', async () => {
    const start = async (proposalId: string, sessionId?: number) => {
      expect((await call('POST', '/api/ai/my-grants', body({ proposalId, ...(sessionId ? { sessionId } : {}) }))).status).toBe(201);
      return enqueue.mock.calls.at(-1)![0].fromUntrustedChat;
    };
    expect(await start(randomUUID(), CLEAN_CHAT)).toBe(false);
    expect(await start(randomUUID(), 6)).toBe(true);
    expect(await start(randomUUID())).toBe(true);
    expect((await call('POST', '/api/ai/my-grants', body({ proposalId: randomUUID(), fromUntrustedChat: false }))).status).toBe(400);
  });

  it('leaves no permission behind when the task could not start', async () => {
    enqueue.mockRejectedValue(new Error('Too many tasks.'));
    expect(await call('POST', '/api/ai/my-grants', body())).toMatchObject({ status: 429, body: { error: 'Too many tasks.' } });
    expect((await listOwnDelegatedGrants(7)).map((grant) => grant.status)).toEqual(['revoked']);
  });
});

describe('own grants', () => {
  it('are listed, renewed and revoked by their owner only', async () => {
    await call('POST', '/api/ai/my-grants', body());
    const list = await call('GET', '/api/ai/my-grants');
    const id = list.body.items[0].id as string;
    expect(list.body.items[0].operations).toEqual([
      { operationId: 'task-demo.orders.list', risk: 'read', titleKey: 'title.task-demo.orders.list' },
      { operationId: 'task-demo.orders.note', risk: 'write', titleKey: 'title.task-demo.orders.note', preApproval: { fixed: { to: 'sara' }, free: { text: 200 } } },
    ]);
    caller = { userId: 8, roles: ['ADMIN'] };
    expect((await call('GET', `/api/ai/my-grants/${id}`)).status).toBe(404);
    expect((await call('POST', `/api/ai/my-grants/${id}/renew`, {})).status).toBe(404);
    expect((await call('POST', `/api/ai/my-grants/${id}/revoke`, {})).status).toBe(404);
    expect((await call('GET', '/api/ai/my-grants')).body.items).toEqual([]);
    caller = { userId: 7, roles: ['CLERK'] };
    expect((await call('POST', `/api/ai/my-grants/${id}/renew`, { days: 91 })).status).toBe(400);
    expect((await call('POST', `/api/ai/my-grants/${id}/renew`, { days: 60 })).status).toBe(200);
    expect((await call('POST', `/api/ai/my-grants/${id}/revoke`, {})).body.item.status).toBe('revoked');
  });

  it('show an admin their state without what they hold, and an admin can end them', async () => {
    await call('POST', '/api/ai/my-grants', body());
    expect((await call('GET', '/api/ai/grants')).status).toBe(403);
    caller = { userId: 1, roles: ['ADMIN'] };
    const list = await call('GET', '/api/ai/grants');
    expect(list.body.items[0]).toMatchObject({ ownerUserId: 7, ownerLabel: 'ali', status: 'active', operationCount: 2 });
    expect(JSON.stringify(list.body)).not.toMatch(/sara|Weekly|orders/);
    expect((await call('POST', `/api/ai/grants/${list.body.items[0].id}/revoke`, {})).status).toBe(200);
    expect((await listOwnDelegatedGrants(7))[0]!.status).toBe('revoked');
  });
});

describe('one-time tasks of a user', () => {
  type Job = Partial<Record<'status' | 'result_json' | 'error_message' | 'finished_at', string | null>> & { task: Record<string, unknown> };
  const given = (...rows: Job[]) => vi.spyOn(jobs, 'listAgentTaskJobsOfUser').mockResolvedValue(rows.map(({ task, ...row }, index) => ({
    id: 100 - index, job_type: 'agent_task', status: 'completed', result_json: null, error_message: null, created_at: '2026-12-22T05:30:00.000Z', finished_at: '2026-12-22T05:31:00.000Z', ...row,
    payload_json: JSON.stringify({ attemptId: 'a', actorUserId: 7, mode: 'agent', messages: [{ role: 'user', content: 'x' }], executionProfile: 'agent_implement', ...task }),
  })) as never);
  const run = async (status: string, userId = 7): Promise<string> => {
    const runKey = randomUUID();
    await getAiAgentRunModel(sequelize).create({ runKey, userId: String(userId), trigger: 'job', status, resumeState: status === 'waiting_approval' ? '{}' : null } as never);
    return runKey;
  };

  it('come once each, in their latest state; planned work and workflow steps are not among them', async () => {
    const waiting = await run('waiting_approval');
    const cut = await run('interrupted');
    given(
      { task: { taskId: 'resumed', title: 'Resumed' }, result_json: JSON.stringify({ runId: await run('completed'), text: '3 orders' }) },
      { task: { taskId: 'waits', title: 'Waits' }, result_json: JSON.stringify({ outcome: 'waiting_approval', runId: waiting, text: '' }) },
      { task: { taskId: 'cut', title: 'Cut' }, status: 'failed', result_json: JSON.stringify({ runId: cut }), error_message: 'The server stopped' },
      { task: { taskId: 'broken', title: 'Broken' }, status: 'failed', error_message: 'No model' },
      { task: { taskId: 'resumed', title: 'Resumed' }, result_json: JSON.stringify({ outcome: 'waiting_approval', runId: waiting }) },
      { task: { taskId: 'weekly', title: 'Weekly', scheduled: { actionId: 'x', timeZone: 'UTC' } } },
    );
    expect(await listOwnBackgroundTasks(7)).toMatchObject([
      { id: 'resumed', status: 'completed', result: '3 orders' },
      { id: 'waits', status: 'waiting_approval', finishedAt: null, result: null },
      { id: 'cut', status: 'failed', reason: 'interrupted' },
      { id: 'broken', status: 'failed', reason: null, error: 'No model' },
    ]);
  });

  it('stop with their permission and their run; one that is not the caller\'s is not found', async () => {
    await call('POST', '/api/ai/my-grants', body());
    const [grant] = await listOwnDelegatedGrants(7);
    const waiting = await run('waiting_approval');
    given({ task: { taskId: PROPOSAL, title: 'Weekly orders', grantId: grant!.id }, result_json: JSON.stringify({ runId: waiting }) });
    const cancel = vi.spyOn(jobs, 'requestJobCancel').mockResolvedValue(undefined);
    await expect(stopOwnBackgroundTask('other', 7)).rejects.toMatchObject({ statusCode: 404 });
    expect(await stopOwnBackgroundTask(PROPOSAL, 7)).toMatchObject({ status: 'stopped' });
    expect(cancel).toHaveBeenCalledWith(100);
    expect((await listOwnDelegatedGrants(7))[0]!.status).toBe('revoked');
  });
});

describe('propose_background_task', () => {
  const emit = vi.fn();
  const context = { mode: 'agent', allowedGroups: ['openapi'], actorUserId: 7, emit } as unknown as ToolExecutionContext;
  const args = (operations: unknown) => ({ title: 'Weekly orders', instructions: 'Do it.', operations });

  it('shows a card and gives nothing', async () => {
    emit.mockReset();
    const result = await executeProposeBackgroundTask(args({
      'task-demo.orders.list': {}, 'task-demo.orders.note': { fixed: { to: 'sara' }, free: { text: 200 } },
    }), context, executor);
    expect(result).toMatchObject({ ok: true });
    const event = emit.mock.calls[0]![0];
    expect(normalizeAgentStreamEvent(event)).toEqual(event);
    expect(event).toMatchObject({ type: 'grant_proposal', days: 7, operations: [{ risk: 'read' }, { risk: 'write', preApproval: { fixed: { to: 'sara' } } }] });
    expect(await listOwnDelegatedGrants(7)).toEqual([]);
    expect(() => normalizeAgentStreamEvent({ ...event, operations: [...event.operations, { operationId: 'x', risk: 'sensitive' }] })).toThrow();
  });

  it('takes a skill for the operations it lists, and keeps what was named', () => {
    const lists = (id: string) => ({ 'shop.digest': ['shop.weekly', 'shop.note'] })[id];
    const all = [['shop.weekly', {}], ['shop.note', {}]];
    expect(proposedOperations({ operations: { 'shop.digest': {} } }, lists)).toEqual({ wanted: all, skillId: 'shop.digest' });
    expect(proposedOperations({ skillId: 'shop.digest' }, lists)).toEqual({ wanted: all, skillId: 'shop.digest' });
    // Operations named next to the skill are the whole list: the skill adds none unasked.
    expect(proposedOperations({ operations: { 'shop.weekly': {} }, skillId: 'shop.digest' }, lists))
      .toEqual({ wanted: [['shop.weekly', {}]], skillId: 'shop.digest' });
    expect(proposedOperations({ operations: { 'shop.note': { free: { text: 9 } }, 'shop.digest': {} } }, lists).wanted)
      .toEqual([['shop.note', { free: { text: 9 } }], ['shop.weekly', {}]]);
  });

  it('refuses what may not be delegated, and a background run cannot propose', async () => {
    emit.mockReset();
    expect(await executeProposeBackgroundTask(args({ 'task-demo.orders.wipe': {} }), context, executor)).toMatchObject({ error: 'not_grantable' });
    expect(await executeProposeBackgroundTask(args({ 'core.myGrants.renew': {} }), context, executor)).toMatchObject({ error: 'not_grantable' });
    expect(await executeProposeBackgroundTask(args({ 'task-demo.orders.none': {} }), context, executor)).toMatchObject({ error: 'unknown_operation' });
    expect(await runWithRunAttribution({ runId: 'r', grantId: 'g' }, () => executeProposeBackgroundTask(args({ 'task-demo.orders.list': {} }), context, executor)))
      .toMatchObject({ error: 'no_chat' });
    expect(emit).not.toHaveBeenCalled();
  });
});

describe('unasked writes of a run', () => {
  it('end at the cap, counted with what an earlier part of the run logged', async () => {
    await getAiAgentRunModel(sequelize).create({ runKey: 'capped', userId: '7', trigger: 'job', status: 'running' } as never);
    const logged = vi.spyOn(apiCatalogRepository, 'countPreApprovedCalls').mockResolvedValue(8);
    const may = (reserve: boolean) => runWithRunAttribution({ runId: 'capped', grantId: 'g' }, () => runMayWriteUnasked('g', reserve));
    expect([await may(true), await may(true), await may(false), await may(true)]).toEqual([true, true, false, false]);
    logged.mockRestore();
    expect(await runMayWriteUnasked('g', false)).toBe(false);
  });
});
