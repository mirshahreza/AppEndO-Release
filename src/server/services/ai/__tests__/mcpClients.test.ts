import http from 'node:http';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiManager } from '../../../../core/ai/AiManager';
import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';
import { createPhase1ToolRegistry } from '../../../../core/ai/tools/ToolRegistry';
import { AI_CAPABILITY_PACK_IDS } from '../../../../shared/api/contracts/ai/capabilityPacks';
import { DEFAULT_AI_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { MCP_CLIENT_KEY_PREFIX, MCP_CLIENT_MAX_ACTIVE } from '../../../../shared/api/contracts/ai/mcpClient';
import { getMcpClientModel } from '../../../domain/ai/mcpClientSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import * as userQueryHelpers from '../../../domain/users/userQueryHelpers';
import * as users from '../../../domain/users/userRepository';
import { OperationRegistry, type OperationDefinition } from '../../api-catalog/operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../../api-catalog/operationExecutor';
import { registerBuiltinCapabilityPacks } from '../mcp/builtin';
import { AGENT_PACK_TOOL_GROUPS } from '../mcp/builtin/agentPackRuntime';
import { INBOUND_TOOL_ACCESS } from '../mcp/inbound/inboundToolAccess';
import {
  configureMcpClientsSequelizeForTests,
  createOwnMcpClient,
  listMcpClientsForAdmin,
  listOwnMcpClients,
  openCurrentMcpClient,
  openMcpClientByKey,
  revokeMcpClientAsAdmin,
  revokeOwnMcpClient,
} from '../mcpClients.service';

/** #203 — an outside program works as the user of its key, with their access now and never more. */

const CATALOG = 'mcp-demo';
const operation = (id: string, risk: OperationDefinition['risk'], over: Partial<OperationDefinition> = {}): OperationDefinition => ({
  id,
  catalogId: CATALOG,
  routes: [{ method: risk === 'read' ? 'GET' : 'POST', path: `/api/${id}` }],
  summary: 's', purpose: 'p', titleKey: 't', examplesKey: 'e',
  input: { type: 'object', properties: { text: { type: 'string', description: 'Text.' } }, additionalProperties: false },
  risk,
  ...over,
});
const user = (id: number, role: string, over: Record<string, unknown> = {}) => ({
  id, email: `u${id}@example.test`, username: `u${id}`, role, roles: [role], locked: false, must_change_password: false, ...over,
});

let sequelize: Sequelize;
let people: Map<number, ReturnType<typeof user>>;

const host = (whoMayConnect: 'developers' | 'everyone' = 'everyone', enabled = true) => aiManager.reloadFromSettings({
  ...DEFAULT_AI_SETTINGS, mcp: { ...DEFAULT_AI_SETTINGS.mcp, inboundHost: { enabled, whoMayConnect } },
});
const make = (userId = 7, access: 'read' | 'write' = 'read', name = 'Editor') => (
  createOwnMcpClient({ name, access, days: 30 }, { userId, roles: people.get(userId)?.roles ?? [] })
);

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureRecordEventSequelizeForTests(sequelize);
  configureMcpClientsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getMcpClientModel(sequelize).sync();
  people = new Map([[7, user(7, 'CLERK')], [8, user(8, 'VIEWER')]]);
  vi.spyOn(users, 'findAuthUserRecordById').mockImplementation(async (id) => people.get(Number(id)) as never);
  vi.spyOn(userQueryHelpers, 'loadUsernameMap').mockResolvedValue(new Map([[7, 'u7'], [8, 'u8']]));
  host();
});

afterEach(async () => {
  vi.restoreAllMocks();
  aiManager.reloadFromSettings(DEFAULT_AI_SETTINGS);
  configureRecordEventSequelizeForTests(null);
  configureMcpClientsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

describe('keys of outside programs', () => {
  it('are shown once and kept only as a hash', async () => {
    const { item, key } = await make();
    expect(key.startsWith(MCP_CLIENT_KEY_PREFIX)).toBe(true);
    const [row] = await getMcpClientModel(sequelize).findAll({ raw: true });
    expect(JSON.stringify(row)).not.toContain(key);
    const events = await getRecordEventModel(sequelize).findAll({ raw: true });
    expect(JSON.stringify(events)).not.toContain(key);
    expect(events).toHaveLength(1);
    expect(JSON.stringify(await listOwnMcpClients(7))).not.toContain(key);
    expect(item).toMatchObject({ name: 'Editor', access: 'read', status: 'active', keyHint: key.slice(-4) });
  });

  it('belong to their maker; an admin sees and ends any', async () => {
    const mine = await make(7);
    const other = await make(8);
    expect((await listOwnMcpClients(7)).map((row) => row.id)).toEqual([mine.item.id]);
    await expect(revokeOwnMcpClient(other.item.id, 7)).rejects.toMatchObject({ statusCode: 404 });
    expect((await listMcpClientsForAdmin(1, 50)).items.map((row) => row.ownerLabel).sort()).toEqual(['u7', 'u8']);
    expect((await revokeMcpClientAsAdmin(other.item.id, 1)).status).toBe('revoked');
    await expect(openMcpClientByKey(other.key)).rejects.toMatchObject({ reason: 'revoked' });
    await expect(openMcpClientByKey(mine.key)).resolves.toMatchObject({ ownerUserId: 7 });
  });

  it('are refused at once when anything about the key, its user or the setting no longer holds', async () => {
    const { key } = await make();
    const reason = async () => openMcpClientByKey(key).then(() => null, (error: { reason: string }) => error.reason);
    expect(await reason()).toBeNull();
    people.set(7, user(7, 'CLERK', { locked: true }));
    expect(await reason()).toBe('user_inactive');
    people.set(7, user(7, 'CLERK', { must_change_password: true }));
    expect(await reason()).toBe('password_change_required');
    people.delete(7);
    expect(await reason()).toBe('user_inactive');
    people.set(7, user(7, 'CLERK'));
    host('developers');
    expect(await reason()).toBe('not_allowed');
    host('everyone', false);
    expect(await reason()).toBe('host_disabled');
    host();
    await getMcpClientModel(sequelize).update({ expiresAt: new Date(Date.now() - 1000) }, { where: {} });
    expect(await reason()).toBe('expired');
    await expect(openMcpClientByKey(undefined)).rejects.toMatchObject({ reason: 'unknown_key' });
  });

  it('are made only by those the admin lets, with a term, and not without end', async () => {
    await expect(createOwnMcpClient({ name: 'x', access: 'read', days: 366 }, { userId: 7 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(createOwnMcpClient({ name: ' ', access: 'read', days: 30 }, { userId: 7 })).rejects.toMatchObject({ statusCode: 400 });
    host('developers');
    await expect(make()).rejects.toMatchObject({ statusCode: 403 });
    host();
    for (let i = 0; i < MCP_CLIENT_MAX_ACTIVE; i += 1) await make(); // eslint-disable-line no-await-in-loop
    await expect(make()).rejects.toMatchObject({ statusCode: 409 });
    await expect(make(8)).resolves.toBeTruthy();
  });
});

describe('operations of outside programs', () => {
  const setup = (over: Partial<OperationExecutorDeps> = {}) => {
    const registry = new OperationRegistry();
    registry.register([
      operation('mcp-demo.orders.list', 'read'),
      operation('mcp-demo.orders.note', 'write'),
      operation('mcp-demo.orders.wipe', 'sensitive'),
      operation('core.mcpDemo.set', 'write', { catalogId: 'core' }),
    ]);
    const deps: OperationExecutorDeps = {
      registry,
      loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set([CATALOG, 'core']) }),
      loadOverrides: async () => new Map(),
      canAccessRoute: vi.fn(async () => true),
      resolveIdentity: () => ({ accessToken: 'request-token', clientIp: null, userId: '1' }),
      openMcpClient: openCurrentMcpClient,
      // Each user has their own rows: the answer depends only on whose token came.
      dispatch: vi.fn(async (identity) => ({ statusCode: 200, body: { owner: identity.userId } })),
      writeCallLog: vi.fn(async () => undefined),
      ...over,
    };
    return { deps, executor: createOperationExecutor(deps) };
  };
  // The caller says admin 1: a program must never get that.
  const caller = { principal: { isAdmin: true, roles: ['ADMIN'], isAuthenticated: true }, actorUserId: 1 };
  const as = <T>(clientId: string, fn: () => Promise<T>) => runWithRunAttribution({ runId: `mcp:${clientId}`, mcpClientId: clientId }, fn);

  it('two programs of two users each see only what is their user\'s', async () => {
    const [seven, eight] = [await make(7), await make(8)];
    const { deps, executor } = setup();
    const owner = async (id: string) => (await as(id, () => executor.run('mcp-demo.orders.list', {}, caller)) as { data?: unknown });
    expect(JSON.stringify(await owner(seven.item.id))).toContain('"owner":"7"');
    expect(JSON.stringify(await owner(eight.item.id))).toContain('"owner":"8"');
    const claims = vi.mocked(deps.dispatch).mock.calls.map(([identity]) => JSON.parse(Buffer.from(identity.accessToken.split('.')[1]!, 'base64url').toString()));
    expect(claims).toMatchObject([{ dg: `mcp:${seven.item.id}`, roles: ['CLERK'] }, { dg: `mcp:${eight.item.id}`, roles: ['VIEWER'] }]);
    expect(deps.canAccessRoute).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ isAdmin: false, roles: ['VIEWER'] }));
    expect(deps.writeCallLog).toHaveBeenLastCalledWith(expect.objectContaining({ mcpClientId: eight.item.id, outcome: 'ok' }));
  });

  it('a read key reads only; a write key changes data without asking, and is logged so', async () => {
    const [read, write] = [await make(7, 'read'), await make(7, 'write')];
    const { deps, executor } = setup();
    const names = async (id: string) => (await as(id, () => executor.visibleOperations(caller))).map((row) => row.operation.id);
    expect(await names(read.item.id)).toEqual(['mcp-demo.orders.list']);
    expect(await names(write.item.id)).toEqual(['mcp-demo.orders.list', 'mcp-demo.orders.note']);
    expect(await as(read.item.id, () => executor.run('mcp-demo.orders.note', { text: 'a' }, caller))).toMatchObject({ error: 'program_refused' });
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(await as(write.item.id, () => executor.run('mcp-demo.orders.note', { text: 'a' }, caller))).toMatchObject({ ok: true });
    expect(deps.writeCallLog).toHaveBeenLastCalledWith(expect.objectContaining({ approval: 'pre_approved', mcpClientId: write.item.id }));
  });

  it('no key runs what needs the user there', async () => {
    people.set(7, user(7, 'DEVELOPER'));
    const { item } = await make(7, 'write');
    const { deps, executor } = setup();
    for (const id of ['mcp-demo.orders.wipe', 'core.mcpDemo.set']) {
      // eslint-disable-next-line no-await-in-loop
      expect(await as(item.id, () => executor.run(id, {}, caller)), id).toMatchObject({ error: 'program_refused' });
    }
    expect(deps.dispatch).not.toHaveBeenCalled();
  });

  it('a key ended in the middle, a lost role and a stop for the user hold for the next operation', async () => {
    const { item } = await make(7);
    let mayRead = true;
    let stopped: number | undefined;
    const { executor } = setup({ canAccessRoute: async () => mayRead, isStopped: async (_id, userId) => userId === stopped });
    const run = () => as(item.id, () => executor.run('mcp-demo.orders.list', {}, caller));
    expect(await run()).toMatchObject({ ok: true });
    mayRead = false;
    expect(await run()).toMatchObject({ ok: false });
    mayRead = true;
    stopped = 7;
    expect(await run()).toMatchObject({ error: 'stopped' });
    stopped = undefined;
    await revokeOwnMcpClient(item.id, 7);
    expect(await run()).toMatchObject({ error: 'program_refused' });
    expect(await as(item.id, () => executor.visibleOperations(caller))).toEqual([]);
  });
});

describe('tools of outside programs', () => {
  it('every built-in tool has a line that says which key may call it', () => {
    const registry = createPhase1ToolRegistry('agent', [...AGENT_PACK_TOOL_GROUPS]);
    registerBuiltinCapabilityPacks(registry, [...AI_CAPABILITY_PACK_IDS]);
    const names = registry.listDefinitions().map((tool) => tool.name);
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((name) => !(name in INBOUND_TOOL_ACCESS))).toEqual([]);
  });
});

describe('the routes of the keys', () => {
  it('make a key only for a person who acts as themself', async () => {
    vi.resetModules();
    let asUser: Record<string, unknown> = {};
    let viaAssistant = false;
    vi.doMock('../../../middleware/auth.middleware', async (importOriginal) => ({
      ...(await importOriginal<object>()),
      requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => { Object.assign(req, asUser); next(); },
      requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
    }));
    vi.doMock('../../../domain/client-context/assistantDispatchMark', () => ({ readAssistantDispatchMark: () => (viaAssistant ? { runId: 'r' } : null) }));
    const createOwn = vi.fn(async () => ({ item: { id: 'k' }, key: 'secret' }));
    vi.doMock('../mcpClients.service', () => ({
      createOwnMcpClient: createOwn, listOwnMcpClients: vi.fn(async () => []), mayUserConnectPrograms: () => true,
      listMcpClientsForAdmin: vi.fn(), revokeMcpClientAsAdmin: vi.fn(), revokeOwnMcpClient: vi.fn(),
    }));
    vi.doMock('../mcp/inbound/mcpInboundHost.service', () => ({ closeInboundMcpSessionsOf: vi.fn() }));
    const { mountMcpClientsRoutes } = await import('../../../routes/mcp-clients.routes');
    const app = express();
    app.use(express.json());
    mountMcpClientsRoutes(app);
    const server = await new Promise<http.Server>((resolve) => { const made = app.listen(0, '127.0.0.1', () => resolve(made)); });
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/ai/my-mcp-clients`;
      const create = async () => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status;
      asUser = { auth: { userId: '7', roles: ['CLERK'] } };
      expect(await create()).toBe(201);
      viaAssistant = true;
      expect(await create()).toBe(403);
      viaAssistant = false;
      asUser = { ...asUser, impersonatorId: '1' };
      expect(await create()).toBe(403);
      expect(createOwn).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      for (const path of ['../../../middleware/auth.middleware', '../../../domain/client-context/assistantDispatchMark', '../mcpClients.service', '../mcp/inbound/mcpInboundHost.service']) vi.doUnmock(path);
    }
  });
});
