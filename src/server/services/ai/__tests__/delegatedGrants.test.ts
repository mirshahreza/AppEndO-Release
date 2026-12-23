import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';
import { runApprovedToolCall } from '../../../../core/ai/tools/native/endoApprovalBroker';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getDelegatedGrantModel } from '../../../domain/ai/delegatedGrantSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import * as users from '../../../domain/users/userRepository';
import { OperationRegistry, operationRegistry, type OperationDefinition } from '../../api-catalog/operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../../api-catalog/operationExecutor';
import { configureAgentRunsSequelizeForTests } from '../agentRuns';
import {
  configureDelegatedGrantsSequelizeForTests,
  createDelegatedGrant,
  listOwnDelegatedGrants,
  markDelegatedGrantUsed,
  openCurrentRunGrant,
  openDelegatedGrant,
  readOwnDelegatedGrant,
  recordDelegatedGrantRefusal,
  renewOwnDelegatedGrant,
  revokeDelegatedGrantAsAdmin,
  revokeOwnDelegatedGrant,
} from '../delegatedGrants.service';

/** #243 — a background run acts as its user only within the grant, read again before every operation. */

const CATALOG = 'grant-demo';
const operation = (id: string, risk: OperationDefinition['risk'], over: Partial<OperationDefinition> = {}): OperationDefinition => ({
  id,
  catalogId: CATALOG,
  routes: [{ method: risk === 'read' ? 'GET' : 'POST', path: `/api/${id}` }],
  summary: 's', purpose: 'p', titleKey: 't', examplesKey: 'e',
  input: { type: 'object', properties: { text: { type: 'string', description: 'Text.' } }, additionalProperties: false },
  risk,
  ...over,
});
const OPS = [
  operation('grant-demo.orders.list', 'read'),
  operation('grant-demo.orders.note', 'write'),
  operation('grant-demo.orders.other', 'read'),
  operation('grant-demo.orders.wipe', 'sensitive'),
  operation('core.grantDemo.set', 'write', { catalogId: 'core' }),
];
const user = (over: Record<string, unknown> = {}) => ({
  id: 7, email: 'u@example.test', username: 'u', role: 'CLERK', roles: ['CLERK'], locked: false, must_change_password: false, ...over,
});

let sequelize: Sequelize;
let registry: OperationRegistry;
let currentUser: ReturnType<typeof user> | undefined;

const create = (over: Partial<Parameters<typeof createDelegatedGrant>[0]> = {}) => createDelegatedGrant({
  ownerUserId: 7, subjectKind: 'agent_task', subjectId: 'task-1', title: 'Weekly orders', maxRisk: 'write', createdVia: 'chat',
  operations: [{ operationId: 'grant-demo.orders.list' }, { operationId: 'grant-demo.orders.note' }], ...over,
}, new Map());

const setup = (over: Partial<OperationExecutorDeps> = {}) => {
  const deps: OperationExecutorDeps = {
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set([CATALOG, 'core']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: vi.fn(async () => true),
    // The request around the run is a real user's: a run with a grant must not use it.
    resolveIdentity: () => ({ accessToken: 'request-token', clientIp: null, userId: '7' }),
    openGrant: openCurrentRunGrant,
    onGrantUsed: markDelegatedGrantUsed,
    onGrantRefused: recordDelegatedGrantRefusal,
    dispatch: vi.fn(async () => ({ statusCode: 200, body: { ok: true } })),
    writeCallLog: vi.fn(async () => undefined),
    ...over,
  };
  return { deps, executor: createOperationExecutor(deps) };
};
const caller = { principal: { isAdmin: false, roles: [], isAuthenticated: false }, actorUserId: 7 };
const under = <T>(grantId: string, fn: () => Promise<T>) => runWithRunAttribution({ runId: 'run-1', grantId }, fn);

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureRecordEventSequelizeForTests(sequelize);
  configureDelegatedGrantsSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getDelegatedGrantModel(sequelize).sync();
  await getAiAgentRunModel(sequelize).sync();
  registry = new OperationRegistry();
  registry.register(OPS);
  vi.spyOn(operationRegistry, 'get').mockImplementation((id) => registry.get(id));
  currentUser = user();
  vi.spyOn(users, 'findAuthUserRecordById').mockImplementation(async () => currentUser as never);
});

afterEach(async () => {
  vi.restoreAllMocks();
  configureRecordEventSequelizeForTests(null);
  configureDelegatedGrantsSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

const events = async (grantId: string) => (await getRecordEventModel(sequelize).findAll({ where: { subjectId: grantId }, order: [['subjectSeq', 'ASC']] }))
  .map((row) => row.eventKind);

describe('delegated grants', () => {
  it('hold only operations that may run without the user', async () => {
    await expect(create({ operations: [{ operationId: 'grant-demo.orders.wipe' }] })).rejects.toThrow('cannot run without the user');
    await expect(create({ operations: [{ operationId: 'core.grantDemo.set' }] })).rejects.toThrow('cannot run without the user');
    await expect(create({ maxRisk: 'read' })).rejects.toThrow('above the risk');
    await expect(create({ operations: [{ operationId: 'grant-demo.none' }] })).rejects.toThrow('does not exist');
    await expect(create({ days: 91 })).rejects.toThrow('1 to 90');
    expect(await listOwnDelegatedGrants(7)).toEqual([]);
  });

  it('belong to their owner, renew the same grant, and record what happened', async () => {
    const grant = await create();
    expect(new Date(grant.expiresAt).getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    expect(await readOwnDelegatedGrant(grant.id, 8)).toBeNull();
    await expect(renewOwnDelegatedGrant(grant.id, 8)).rejects.toMatchObject({ statusCode: 404 });
    await expect(revokeOwnDelegatedGrant(grant.id, 8)).rejects.toMatchObject({ statusCode: 404 });
    const renewed = await renewOwnDelegatedGrant(grant.id, 7, 60);
    expect(renewed.id).toBe(grant.id);
    expect(renewed.operations).toEqual(grant.operations);
    expect((await revokeOwnDelegatedGrant(grant.id, 7)).status).toBe('revoked');
    await expect(renewOwnDelegatedGrant(grant.id, 7)).rejects.toMatchObject({ statusCode: 409 });
    expect(await events(grant.id)).toEqual(['created', 'field.changed', 'status.changed']);
  });

  it('stop the run that waits for an approval when they are revoked', async () => {
    const grant = await create();
    const row = (runKey: string, grantId?: string) => getAiAgentRunModel(sequelize).create({
      runKey, userId: '7', trigger: 'job', status: 'waiting_approval',
      resumeState: JSON.stringify({ request: {}, pause: { approvals: [] }, decisions: {}, agentTask: { taskId: 't', ...(grantId ? { grantId } : {}) } }),
    } as never);
    await row('with-grant', grant.id);
    await row('other');
    await revokeDelegatedGrantAsAdmin(grant.id, 1);
    const status = async (runKey: string) => (await getAiAgentRunModel(sequelize).findOne({ where: { runKey } }))!.status;
    expect(await status('with-grant')).toBe('stopped');
    expect(await status('other')).toBe('waiting_approval');
  });

  it('are refused for other work, another user, an inactive user and after they end', async () => {
    const grant = await create();
    const open = (over = {}) => openDelegatedGrant(grant.id, { ownerUserId: 7, subjectKind: 'agent_task', subjectId: 'task-1', ...over });
    await expect(open()).resolves.toMatchObject({ principal: { roles: ['CLERK'], isAdmin: false } });
    await expect(open({ subjectId: 'task-2' })).rejects.toMatchObject({ reason: 'other_subject' });
    await expect(open({ ownerUserId: 8 })).rejects.toMatchObject({ reason: 'other_owner' });
    currentUser = user({ locked: true });
    await expect(open()).rejects.toMatchObject({ reason: 'user_inactive' });
    currentUser = user({ must_change_password: true });
    await expect(open()).rejects.toMatchObject({ reason: 'password_change_required' });
    currentUser = user();
    await getDelegatedGrantModel(sequelize).update({ expiresAt: new Date(Date.now() - 1000) }, { where: {} });
    await expect(open()).rejects.toMatchObject({ reason: 'expired' });
  });
});

describe('operations under a grant', () => {
  it('run as the grant\'s user, with the roles they have now, never with the request around', async () => {
    const grant = await create();
    const { deps, executor } = setup();
    currentUser = user({ role: 'VIEWER', roles: ['VIEWER'] });
    expect(await under(grant.id, () => executor.run('grant-demo.orders.list', {}, caller))).toMatchObject({ ok: true });
    const identity = vi.mocked(deps.dispatch).mock.calls[0]![0];
    expect(identity.accessToken).not.toBe('request-token');
    expect(JSON.parse(Buffer.from(identity.accessToken.split('.')[1]!, 'base64url').toString())).toMatchObject({
      dg: grant.id, roles: ['VIEWER'], type: 'access',
    });
    expect(deps.canAccessRoute).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ roles: ['VIEWER'] }));
    expect(deps.writeCallLog).toHaveBeenCalledWith(expect.objectContaining({ grantId: grant.id, outcome: 'ok' }));
    expect((await readOwnDelegatedGrant(grant.id, 7))!.lastUsedAt).not.toBeNull();
  });

  it('are refused outside the list, though the user could run them, and are not found', async () => {
    const grant = await create();
    const { deps, executor } = setup();
    expect(await under(grant.id, () => executor.run('grant-demo.orders.other', {}, caller)))
      .toMatchObject({ ok: false, error: 'grant_refused', details: { reason: 'not_in_grant' } });
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect((await under(grant.id, () => executor.visibleOperations(caller))).map((item) => item.operation.id))
      .toEqual(['grant-demo.orders.list', 'grant-demo.orders.note']);
    expect(await events(grant.id)).toEqual(['created', 'access.denied']);
  });

  it('ask before a write, and stop after a revoke even when the write was approved', async () => {
    const grant = await create();
    const { deps, executor } = setup();
    expect(await under(grant.id, () => executor.approvalAsk('grant-demo.orders.note', { text: 'a' }, caller))).toMatchObject({ kind: 'api' });
    expect(await under(grant.id, () => executor.run('grant-demo.orders.note', { text: 'a' }, caller))).toMatchObject({ error: 'approval_required' });
    const approved = () => under(grant.id, () => runApprovedToolCall('c', () => executor.run('grant-demo.orders.note', { text: 'a' }, caller)));
    expect(await approved()).toMatchObject({ ok: true });
    await revokeOwnDelegatedGrant(grant.id, 7);
    expect(await approved()).toMatchObject({ error: 'grant_refused', details: { reason: 'revoked' } });
    expect(deps.dispatch).toHaveBeenCalledTimes(1);
  });

  it('are refused when the risk was raised or the operation changed in a breaking way', async () => {
    const grant = await create();
    const raised = setup({ loadOverrides: async () => new Map([['grant-demo.orders.note', { risk: 'sensitive' } as never]]) });
    expect(await under(grant.id, () => raised.executor.run('grant-demo.orders.note', {}, caller))).toMatchObject({ details: { reason: 'not_grantable' } });
    registry = new OperationRegistry();
    registry.register([operation('grant-demo.orders.list', 'read', { routes: [{ method: 'GET', path: '/api/elsewhere' }] })]);
    expect(await under(grant.id, () => setup().executor.run('grant-demo.orders.list', {}, caller))).toMatchObject({ details: { reason: 'breaking_change' } });
  });
});
