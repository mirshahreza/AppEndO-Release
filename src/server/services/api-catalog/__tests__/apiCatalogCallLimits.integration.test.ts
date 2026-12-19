import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { BUILT_IN_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';

/** #582 — call quotas and idempotency keys against real tables (sqlite), for run_operation and the proxy. */

const holder: { sequelize: Sequelize | null } = { sequelize: null };

const { catalogOutboundJsonRequest } = vi.hoisted(() => ({ catalogOutboundJsonRequest: vi.fn() }));

vi.mock('../apiCatalogOutboundHttp.service', () => ({ catalogOutboundJsonRequest, postCatalogFormUrlEncoded: vi.fn() }));

vi.mock('../../ai/mcp/mcpUrlGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ai/mcp/mcpUrlGuard')>();
  return { ...actual, validateMcpRemoteUrl: vi.fn(async (url: string) => new URL(url)) };
});

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => {
    if (!holder.sequelize) throw new Error('test sequelize not ready');
    return holder.sequelize;
  },
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

vi.mock('../../../domain/api-catalog/apiCatalogConnectionVault', () => ({
  setApiCatalogConnectionSecret: vi.fn(),
  getApiCatalogConnectionSecret: vi.fn(async () => 'key'),
  getApiCatalogConnectionOAuthTokens: vi.fn(),
  setApiCatalogConnectionOAuthTokens: vi.fn(),
  deleteApiCatalogConnectionSecrets: vi.fn(),
}));

vi.mock('../../../domain/security/credentialVault/credentialVault', () => ({
  setSecret: vi.fn(),
  getSecret: vi.fn(),
  deleteSecretsForOwner: vi.fn(),
}));

const repo = async () => (await import('../../../domain/api-catalog/apiCatalogCallLimitsRepository')).apiCatalogCallLimitsRepository;
const limitsModule = () => import('../apiCatalogCallLimits.service');

const createThing: OperationDefinition = {
  id: 'core.things.create',
  catalogId: BUILT_IN_CATALOG_ID,
  routes: [{ method: 'POST', path: '/api/things' }],
  summary: 'Creates a thing.',
  purpose: 'Add a thing.',
  titleKey: 'apiCatalog.ops.core.things.create.title',
  examplesKey: 'apiCatalog.ops.core.things.create.examples',
  input: { type: 'object', properties: { name: { type: 'string', description: 'Name.' } }, required: ['name'], additionalProperties: false },
  risk: 'write',
};
const listThings: OperationDefinition = {
  ...createThing,
  id: 'core.things.list',
  routes: [{ method: 'GET', path: '/api/things' }],
  input: { type: 'object', properties: {}, additionalProperties: false },
  risk: 'read',
};

const editor = { principal: { isAdmin: false, roles: ['EDITOR'] }, actorUserId: 7 };

/** #31 — a change runs only as a call the user approved. */
const approved = async <T>(fn: () => Promise<T>): Promise<T> => {
  const { runApprovedToolCall } = await import('../../../../core/ai/tools/native/endoApprovalBroker');
  return runApprovedToolCall('call-1', fn);
};

const buildExecutor = async () => {
  const { createOperationExecutor } = await import('../operationExecutor');
  const { apiCatalogRepository } = await import('../../../domain/api-catalog/apiCatalogRepository');
  const { createCallLimits } = await limitsModule();
  const registry = new OperationRegistry();
  registry.register([createThing, listThings]);
  let nextId = 1;
  const dispatch = vi.fn(async () => ({ statusCode: 201, body: { success: true, id: nextId++ } }));
  const executor = createOperationExecutor({
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set([BUILT_IN_CATALOG_ID]) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => ({ accessToken: 'tok', clientIp: '1.2.3.4', userId: '7' }),
    dispatch,
    writeCallLog: (row) => apiCatalogRepository.insertCallLog(row),
    limits: createCallLimits(),
  });
  return { executor, dispatch };
};

describe('API catalog call limits (#582, sqlite)', () => {
  beforeEach(async () => {
    const { resetApiCatalogModelsForTests, ensureApiCatalogTables } = await import('../../../domain/api-catalog/apiCatalogSequelizeModels');
    const { invalidateApiCatalogQuotaCache } = await import('../../../domain/api-catalog/apiCatalogCallLimitsRepository');
    resetApiCatalogModelsForTests();
    invalidateApiCatalogQuotaCache();
    holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    await ensureApiCatalogTables(holder.sequelize);
  });

  afterEach(async () => {
    await holder.sequelize?.close();
    holder.sequelize = null;
    const { resetApiCatalogModelsForTests } = await import('../../../domain/api-catalog/apiCatalogSequelizeModels');
    resetApiCatalogModelsForTests();
    vi.clearAllMocks();
  });

  it('runs a change once per idempotency key and replays the first result', async () => {
    const { executor, dispatch } = await buildExecutor();
    const first = await approved(() => executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'chat-1:create-a' }));
    const second = await approved(() => executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'chat-1:create-a' }));
    expect(first).toMatchObject({ ok: true, statusCode: 201, data: { success: true, id: 1 } });
    expect(second).toMatchObject({ ok: true, statusCode: 201, data: { success: true, id: 1 }, replayed: true });
    expect(dispatch).toHaveBeenCalledTimes(1);

    const conflict = await approved(() => executor.run('core.things.create', { name: 'b' }, editor, { idempotencyKey: 'chat-1:create-a' }));
    expect(conflict).toMatchObject({ ok: false, error: 'idempotency_conflict' });
    expect(dispatch).toHaveBeenCalledTimes(1);

    // Another user, or no key, runs again.
    const other = await approved(() => executor.run('core.things.create', { name: 'a' }, { ...editor, actorUserId: 8 }, { idempotencyKey: 'chat-1:create-a' }));
    expect(other).toMatchObject({ ok: true, data: { id: 2 } });
    expect(other).not.toHaveProperty('replayed');

    const { getApiCatalogModels } = await import('../../../domain/api-catalog/apiCatalogSequelizeModels');
    const log = await getApiCatalogModels().callLog.findAll({ where: { userId: 7 }, raw: true });
    expect(log.map((row) => row.outcome).sort()).toEqual(['ok', 'refused', 'replayed']);
  });

  it('frees the key when the change is not approved or fails, so a retry runs', async () => {
    const { executor, dispatch } = await buildExecutor();
    expect(await executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'retry-key-1' }))
      .toMatchObject({ ok: false, error: 'approval_required' });
    dispatch.mockResolvedValueOnce({ statusCode: 500, body: { message: 'boom' } } as never);
    expect(await approved(() => executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'retry-key-1' })))
      .toMatchObject({ ok: false, error: 'request_failed' });
    expect(await approved(() => executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'retry-key-1' })))
      .toMatchObject({ ok: true, statusCode: 201 });
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('refuses a malformed key, a key still running, and ignores keys on reads', async () => {
    const { executor, dispatch } = await buildExecutor();
    expect(await executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'short' }))
      .toMatchObject({ ok: false, error: 'invalid_idempotency_key' });
    const repository = await repo();
    const { hashArguments } = await limitsModule();
    await repository.claimIdempotencyKey({ userId: 7, scope: 'core.things.create', idemKey: 'busy-key-1', argsHash: hashArguments({ name: 'a' }), ttlMs: 60_000 });
    expect(await executor.run('core.things.create', { name: 'a' }, editor, { idempotencyKey: 'busy-key-1' }))
      .toMatchObject({ ok: false, error: 'idempotency_in_progress' });
    expect(await executor.run('core.things.list', {}, editor, { idempotencyKey: 'short' })).toMatchObject({ ok: true });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('treats expired keys and stale pending keys as new', async () => {
    const { createCallLimits, IDEMPOTENCY_PENDING_STALE_MS } = await limitsModule();
    const repository = await repo();
    let clock = Date.now();
    const limits = createCallLimits(repository, () => clock);
    const begun = await limits.beginIdempotent({ userId: 1, scope: 's', key: 'stale-key-1', args: { a: 1 } });
    expect(begun.kind).toBe('new');
    expect((await limits.beginIdempotent({ userId: 1, scope: 's', key: 'stale-key-1', args: { a: 1 } })).kind).toBe('in_progress');
    clock += IDEMPOTENCY_PENDING_STALE_MS + 1000;
    const again = await limits.beginIdempotent({ userId: 1, scope: 's', key: 'stale-key-1', args: { a: 1 } });
    expect(again.kind).toBe('new');
    await limits.completeIdempotent((again as { token: string }).token, { statusCode: 200, payload: { x: 1 } });
    expect(await limits.beginIdempotent({ userId: 1, scope: 's', key: 'stale-key-1', args: { a: 1 } }))
      .toEqual({ kind: 'replay', result: { statusCode: 200, payload: { x: 1 } } });
    clock += 25 * 60 * 60 * 1000;
    expect((await limits.beginIdempotent({ userId: 1, scope: 's', key: 'stale-key-1', args: { a: 1 } })).kind).toBe('new');
  });

  it('refuses operations over a role quota; refusals do not count, other roles and operations are free', async () => {
    const repository = await repo();
    await repository.createQuota({
      scopeKind: 'role', scopeValue: 'EDITOR', target: 'operation', pattern: 'core.things.*', maxCalls: 2, windowSeconds: 3600, enabled: true,
    }, 1);
    const { executor, dispatch } = await buildExecutor();
    expect(await executor.run('core.things.list', {}, editor)).toMatchObject({ ok: true });
    expect(await executor.run('core.things.create', { wrong: 1 }, editor)).toMatchObject({ ok: false, error: 'invalid_arguments' });
    expect(await approved(() => executor.run('core.things.create', { name: 'a' }, editor))).toMatchObject({ ok: true });
    const refused = await executor.run('core.things.list', {}, editor);
    expect(refused).toMatchObject({ ok: false, error: 'quota_exceeded', details: { maxCalls: 2, windowSeconds: 3600 } });
    expect(refused.ok ? '' : refused.message).toContain('2 call(s) per 1 hour(s)');
    expect(dispatch).toHaveBeenCalledTimes(2);

    const viewer = { ...editor, actorUserId: 9, principal: { isAdmin: false, roles: ['VIEWER'] } };
    expect(await executor.run('core.things.list', {}, viewer)).toMatchObject({ ok: true });
  });

  it('applies user and everyone quotas, and skips disabled ones', async () => {
    const { createCallLimits } = await limitsModule();
    const repository = await repo();
    const { apiCatalogRepository } = await import('../../../domain/api-catalog/apiCatalogRepository');
    await apiCatalogRepository.insertCallLog({
      userId: 5, chatSessionId: null, operationId: 'core.users.list', argsRedacted: '{}', approval: 'none', outcome: 'ok', statusCode: 200, durationMs: 1,
    });
    const limits = createCallLimits(repository);
    const subject = { userId: 5, roles: ['ADMIN'] };
    await repository.createQuota({ scopeKind: 'user', scopeValue: '5', target: 'operation', pattern: 'core.users.list', maxCalls: 1, windowSeconds: 60, enabled: false }, 1);
    expect(await limits.checkQuota('operation', subject, 'core.users.list')).toEqual({ allowed: true });
    await repository.createQuota({ scopeKind: 'everyone', scopeValue: '', target: 'operation', pattern: '*', maxCalls: 1, windowSeconds: 60, enabled: true }, 1);
    expect(await limits.checkQuota('operation', subject, 'core.users.list')).toMatchObject({ allowed: false, maxCalls: 1 });
    expect(await limits.checkQuota('operation', { userId: 6, roles: [] }, 'core.users.list')).toEqual({ allowed: true });
    expect(await limits.checkQuota('proxy', subject, BUILT_IN_CATALOG_ID)).toEqual({ allowed: true });
  });

  it('limits and de-duplicates outbound proxy calls', async () => {
    catalogOutboundJsonRequest.mockResolvedValue({ status: 201, headers: { 'content-type': 'application/json' }, body: { id: 'w1' }, durationMs: 5, truncated: false });
    const { apiCatalogConnectionFamiliesRepository } = await import('../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository');
    const family = await apiCatalogConnectionFamiliesRepository.create({
      catalogId: BUILT_IN_CATALOG_ID, slug: 'proxy', titleKey: 't', authKind: 'api_key', baseUrl: 'https://api.example.com/v1',
      config: { headerName: 'X-Api-Key' }, enabled: true, actorId: 1,
    });
    const { apiCatalogConnectionsRepository } = await import('../../../domain/api-catalog/apiCatalogConnectionsRepository');
    const connection = await apiCatalogConnectionsRepository.create({
      catalogId: BUILT_IN_CATALOG_ID, familyId: family.id, granteeKind: 'user', granteeId: '9', environment: 'sandbox', authKind: 'api_key', actorId: 9,
    });
    const { proxyUserConnectionCall } = await import('../apiCatalogOutboundProxy.service');
    const { createCallLimits } = await limitsModule();
    const limits = createCallLimits(await repo());
    const body = { connectionId: connection.id, method: 'POST', path: '/widgets', body: { name: 'w' }, idempotencyKey: 'proxy-key-1' };

    const first = await proxyUserConnectionCall(9, body, ['EDITOR'], limits);
    const second = await proxyUserConnectionCall(9, body, ['EDITOR'], limits);
    expect(first).toMatchObject({ status: 201, body: { id: 'w1' } });
    expect(second).toMatchObject({ status: 201, body: { id: 'w1' }, replayed: true });
    expect(catalogOutboundJsonRequest).toHaveBeenCalledTimes(1);
    await expect(proxyUserConnectionCall(9, { ...body, body: { name: 'other' } }, ['EDITOR'], limits)).rejects.toMatchObject({ statusCode: 409 });

    await (await repo()).createQuota({
      scopeKind: 'role', scopeValue: 'EDITOR', target: 'proxy', pattern: BUILT_IN_CATALOG_ID, maxCalls: 1, windowSeconds: 3600, enabled: true,
    }, 1);
    await expect(proxyUserConnectionCall(9, { ...body, idempotencyKey: undefined }, ['EDITOR'], limits)).rejects.toMatchObject({ statusCode: 429 });
    expect(catalogOutboundJsonRequest).toHaveBeenCalledTimes(1);
  });
});
