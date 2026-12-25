/**
 * #31 decision 14 — a regular user's Data API call applies Record Policy (row Scope) and Function
 * Access Control (Capability) on every operation kind, both over HTTP and through the assistant's
 * in-process dispatch, and the per-user GET / pivot caches do not carry rows between users.
 *
 * Real pieces: the managed-function proxy, the Data API runner + executor, Record Policy compile
 * and merge, the GET response cache and pivot result cache logic (on an in-memory cache), and an
 * in-memory SQLite table. Stores, sessions and the route registry are stubbed.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import { DataTypes, Sequelize, type ModelStatic, type Model } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  sequelize: null as unknown as import('sequelize').Sequelize,
  Orders: null as unknown,
  functions: [] as Array<Record<string, unknown>>,
}));

vi.mock('../../../../core/cache/CacheManager', () => ({
  cacheManager: {
    get: vi.fn(async (key: string) => state.cache.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown) => { state.cache.set(key, value); }),
    invalidateByPrefix: vi.fn(async (prefix: string) => {
      let removed = 0;
      for (const key of [...state.cache.keys()]) {
        if (key.startsWith(prefix)) {
          state.cache.delete(key);
          removed += 1;
        }
      }
      return removed;
    }),
  },
}));

const MODEL = {
  id: 'em_scope_orders',
  dataSourceId: 'ds_scope',
  objectName: 'orders',
  objectType: 'TABLE',
  primaryKey: 'id',
  columns: [
    { name: 'id', field: 'id', dataType: 'integer', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
    { name: 'owner_id', field: 'owner_id', dataType: 'integer', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: false, isForeignKey: false },
    { name: 'title', field: 'title', dataType: 'text', sequelizeType: 'STRING', allowNull: true, isPrimaryKey: false, isForeignKey: false },
    { name: 'archived', field: 'archived', dataType: 'integer', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: false, isForeignKey: false },
  ],
};

const OWN_ROWS_TREE = { kind: 'filter' as const, filterId: 'rp_own_rows' };

const DEFINITION = {
  id: 'ea_scope_orders',
  edgeModelId: MODEL.id,
  label: 'Orders',
  basePath: '/api/orders',
  status: 'published',
  publishedAt: '2026-01-01T00:00:00.000Z',
  // Archived rows are hidden for everyone, admins included: defaultWhere still applies under scope.
  defaultWhere: { archived: 0 },
  runtime: { hooks: {} },
  operations: [
    // The first GET has no scope: the GET cache must still go per user because the list below is scoped.
    { id: 'op_titles', kind: 'list', method: 'GET', enabled: true, fields: { read: ['id', 'title'] } },
    { id: 'op_lookup', kind: 'lookup', method: 'GET', pathPattern: '/api/orders/by-title/:title', enabled: true, recordScopeTree: OWN_ROWS_TREE },
    { id: 'op_list', kind: 'list', method: 'GET', enabled: true, recordScopeTree: OWN_ROWS_TREE, query: { defaultPageSize: 50, maxPageSize: 100 } },
    { id: 'op_get', kind: 'getOne', method: 'GET', enabled: true, recordScopeTree: OWN_ROWS_TREE },
    { id: 'op_patch', kind: 'patch', method: 'PATCH', enabled: true, recordScopeTree: OWN_ROWS_TREE, fields: { write: ['title'] } },
    { id: 'op_delete', kind: 'delete', method: 'DELETE', enabled: true, recordScopeTree: OWN_ROWS_TREE },
    { id: 'op_pivot', kind: 'pivot', method: 'POST', enabled: true, recordScopeTree: OWN_ROWS_TREE },
    {
      id: 'op_routine',
      kind: 'routine',
      method: 'POST',
      enabled: true,
      recordScopeTree: OWN_ROWS_TREE,
      routine: { objectType: 'FUNCTION', paramMap: {} },
    },
  ],
};

vi.mock('../edgeApiStore', () => ({
  getEdgeApiDefinitionById: vi.fn((id: string) => (id === DEFINITION.id ? DEFINITION : null)),
  getSharedEdgeApiDefinitionById: vi.fn((id: string) => (id === DEFINITION.id ? DEFINITION : null)),
  listEdgeApiDefinitions: vi.fn(() => [DEFINITION]),
}));

vi.mock('../edgeModelStore', () => ({
  getEdgeModelById: vi.fn((id: string) => (id === MODEL.id ? MODEL : null)),
  getSharedEdgeModelById: vi.fn((id: string) => (id === MODEL.id ? MODEL : null)),
  listEdgeModels: vi.fn(() => [MODEL]),
  openSharedEdgeModels: vi.fn(() => ({ get: (id: string) => (id === MODEL.id ? MODEL : null), position: () => 0 })),
}));

vi.mock('../sequelize/associationRegistry', () => ({
  loadAssociationContext: vi.fn(() => ({ defs: [] })),
}));

vi.mock('../sequelize/edgeSequelizeFactory', () => ({
  EdgeSequelizeFactory: class {
    getOrCreate = vi.fn(async () => state.sequelize);
    buildModelGraph = vi.fn(() => new Map([[MODEL.id, state.Orders]]));
  },
}));

vi.mock('../../../db/dataSourcesStore', () => ({
  getDataSourcesFromSettings: vi.fn(() => [{ id: 'ds_scope', name: 'scope', type: 'SQLite' }]),
}));

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: vi.fn(() => null),
}));

vi.mock('../../../domain/record-events/dataApiHistory', () => ({
  prepareDataApiWriteBody: (body: unknown) => body,
  emitDataApiHistory: vi.fn(async () => undefined),
  emitDataApiAccessDenied: vi.fn(),
}));

vi.mock('../../record-policy/recordPolicyStore', () => ({
  listEnabledRecordPoliciesForModel: vi.fn(() => [{
    id: 'rp_own_rows',
    edgeModelId: 'em_scope_orders',
    name: 'Own rows',
    enabled: true,
    version: 1,
    predicate: { op: 'eq', field: 'owner_id', value: { ref: 'user.id' } },
  }]),
}));

vi.mock('../../record-policy/recordPolicyDenyLog', () => ({
  logRecordPolicyDeny: vi.fn(),
}));

vi.mock('../../attributes/sessionContext.service', () => ({
  getSessionContextForUser: vi.fn(async (userId: number) => ({ serverContext: { 'user.id': userId } })),
}));

// Same scope memberships for every user (none), so `scopeHash` is the same for all of them: the
// caches must still separate users whose filters read `user.*`.
vi.mock('../../record-policy/sessionScope.service', () => ({
  resolveSessionScope: vi.fn(async (input: {
    userId: number; roles: string[]; isAdmin: boolean; email?: string | null; serverContext: Record<string, unknown>;
  }) => ({
    userId: input.userId,
    email: input.email ?? null,
    roles: input.roles,
    isAdmin: input.isAdmin,
    serverContext: input.serverContext,
    userAttrs: {},
    scope: {},
    scopeHash: 's0',
  })),
}));

vi.mock('../../managedFunctionRouteRegistry', () => {
  const compile = (path: string) => new RegExp(`^${path.replace(/:[a-zA-Z]+/g, '([^/]+)')}$`);
  return {
    managedFunctionRouteRegistry: {
      ensureLoaded: vi.fn(async () => undefined),
      isReservedApiPath: vi.fn(() => false),
      resolve: vi.fn((method: string, pathname: string) => {
        for (const fn of state.functions) {
          if (String(fn.method) !== method.toUpperCase()) continue;
          const match = compile(String(fn.path)).exec(pathname);
          if (!match) continue;
          const names = [...String(fn.path).matchAll(/:([a-zA-Z]+)/g)].map((item) => item[1]!);
          return { function: fn, params: Object.fromEntries(names.map((name, index) => [name, match[index + 1]!])) };
        }
        return null;
      }),
    },
  };
});

vi.mock('../../../domain/functions/functionRepository', () => ({
  findManagedFunctionById: vi.fn(async () => null),
}));

vi.mock('../../component-usage/componentUsagePersistence.service', () => ({
  recordComponentUsageHit: vi.fn(),
}));

import { createManagedFunctionProxyMiddleware } from '../../../middleware/managedFunctionProxy.middleware';
import { dispatchInProcess } from '../../api-catalog/inProcessDispatch';
import { DataApiExecutor } from '../dataApiExecutor';

const AUTHENTICATED = { accessMode: 'authenticated', allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [] };
const EDITORS_ONLY = { accessMode: 'specific', allowRoles: ['EDITOR'], allowUsers: [], denyRoles: [], denyUsers: [] };

const managedFunction = (
  operationId: string,
  method: string,
  path: string,
  accessControl: Record<string, unknown> = AUTHENTICATED,
  cacheEnabled = false,
): Record<string, unknown> => ({
  id: `orders.${operationId}`,
  method,
  path,
  code: '',
  engine_type: 'DATA_API',
  metadata_json: JSON.stringify({ edgeApiDefinitionId: DEFINITION.id, edgeApiOperationId: operationId }),
  access_control: JSON.stringify(accessControl),
  use_global_config: false,
  timeout_ms: 30_000,
  cache_enabled: cacheEnabled,
  cache_ttl_ms: 60_000,
  cache_by_param: true,
  cache_by_user: false,
});

/** Tokens stand in for the JWT: the real auth middleware is not under test here. */
const USERS: Record<string, { userId: number; email: string; role: string; roles: string[] }> = {
  'tok-alice': { userId: 7, email: 'alice@example.com', role: 'STAFF', roles: ['STAFF'] },
  'tok-bob': { userId: 8, email: 'bob@example.com', role: 'STAFF', roles: ['STAFF', 'EDITOR'] },
  'tok-dev': { userId: 2, email: 'dev@example.com', role: 'DEVELOPER', roles: ['DEVELOPER'] },
  'tok-admin': { userId: 1, email: 'admin@example.com', role: 'ADMIN', roles: ['ADMIN'] },
};

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const user = USERS[token];
    if (user) req.auth = { ...user } as Request['auth'];
    next();
  });
  app.use(createManagedFunctionProxyMiddleware(vi.fn() as never, { settingsPath: 'unused-settings.json' }));
  app.use((_req: Request, res: Response) => { res.status(404).json({ success: false, error: 'No route.' }); });
  return app;
};

type Call = { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; query?: Record<string, string>; body?: unknown };
type Reply = { statusCode: number; body: Record<string, unknown> };

let app: express.Express;
let server: http.Server;
let baseUrl = '';

/** Direct HTTP: the user's own request, over a real socket. */
const viaHttp = async (token: string, call: Call): Promise<Reply> => {
  const hasBody = call.body !== undefined;
  const query = call.query ? `?${new URLSearchParams(call.query).toString()}` : '';
  const response = await fetch(`${baseUrl}${call.path}${query}`, {
    method: call.method,
    headers: { authorization: `Bearer ${token}`, ...(hasBody ? { 'content-type': 'application/json' } : {}) },
    ...(hasBody ? { body: JSON.stringify(call.body) } : {}),
  });
  const text = await response.text();
  return { statusCode: response.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
};

/** The assistant's run_operation path: the same request, in process, with the user's token. */
const viaAssistant = async (token: string, call: Call): Promise<Reply> => {
  const response = await dispatchInProcess(
    { accessToken: token, clientIp: null, userId: String(USERS[token]!.userId) },
    { method: call.method, path: call.path, query: call.query, body: call.body },
    app,
  );
  return { statusCode: response.statusCode, body: (response.body ?? {}) as Record<string, unknown> };
};

const ids = (reply: Reply): number[] => ((reply.body.data as Array<{ id: number }>) ?? []).map((row) => row.id).sort();

const seedRows = async () => {
  const Orders = state.Orders as ModelStatic<Model>;
  await Orders.destroy({ where: {}, truncate: true });
  await Orders.bulkCreate([
    { id: 1, owner_id: 7, title: 'alice open', archived: 0 },
    { id: 2, owner_id: 7, title: 'alice archived', archived: 1 },
    { id: 3, owner_id: 8, title: 'bob-first', archived: 0 },
    { id: 4, owner_id: 8, title: 'bob second', archived: 0 },
  ]);
};

beforeAll(async () => {
  state.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  state.Orders = state.sequelize.define('orders', {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: true },
    archived: { type: DataTypes.INTEGER, allowNull: false },
  }, { tableName: 'orders', timestamps: false });
  await state.sequelize.sync();
  state.functions = [
    managedFunction('op_lookup', 'GET', '/api/orders/by-title/:title'),
    managedFunction('op_list', 'GET', '/api/orders', AUTHENTICATED, true),
    managedFunction('op_get', 'GET', '/api/orders/:id'),
    managedFunction('op_patch', 'PATCH', '/api/orders/:id', EDITORS_ONLY),
    managedFunction('op_delete', 'DELETE', '/api/orders/:id'),
    managedFunction('op_pivot', 'POST', '/api/orders/pivot'),
    managedFunction('op_routine', 'POST', '/api/orders/routine'),
  ];
  app = buildApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => { server.close(() => resolve()); });
  await state.sequelize.close();
});

beforeEach(async () => {
  state.cache.clear();
  await seedRows();
});

const PATHS = [
  ['HTTP', viaHttp],
  ['assistant in-process dispatch', viaAssistant],
] as const;

describe.each(PATHS)('Data API as a regular user via %s', (_label, call) => {
  it('list returns only the rows in scope, with defaultWhere still applied, and counts only them', async () => {
    const reply = await call('tok-alice', { method: 'GET', path: '/api/orders', query: { includeCount: 'true' } });
    expect(reply.statusCode).toBe(200);
    expect(ids(reply)).toEqual([1]);
    expect(reply.body.count).toBe(1);
  });

  it('getOne of a row outside scope is 404; inside scope is 200', async () => {
    expect((await call('tok-alice', { method: 'GET', path: '/api/orders/3' })).statusCode).toBe(404);
    const own = await call('tok-alice', { method: 'GET', path: '/api/orders/1' });
    expect(own.statusCode).toBe(200);
    expect((own.body.data as { id: number }).id).toBe(1);
  });

  it('lookup of a row outside scope finds nothing', async () => {
    const reply = await call('tok-alice', { method: 'GET', path: '/api/orders/by-title/bob-first' });
    expect(reply.statusCode).toBe(404);
    expect(reply.body.data ?? null).toBeNull();
    const own = await call('tok-bob', { method: 'GET', path: '/api/orders/by-title/bob-first' });
    expect(own.statusCode).toBe(200);
    expect((own.body.data as { id: number }).id).toBe(3);
  });

  it('a write the Capability denies is 403 and changes nothing', async () => {
    const reply = await call('tok-alice', { method: 'PATCH', path: '/api/orders/1', body: { title: 'changed' } });
    expect(reply.statusCode).toBe(403);
    const Orders = state.Orders as ModelStatic<Model>;
    expect((await Orders.findByPk(1))?.get('title')).toBe('alice open');
  });

  it('a write the Capability allows still applies scope: out of scope is 404, in scope is 200', async () => {
    const Orders = state.Orders as ModelStatic<Model>;
    expect((await call('tok-bob', { method: 'PATCH', path: '/api/orders/1', body: { title: 'stolen' } })).statusCode).toBe(404);
    expect((await Orders.findByPk(1))?.get('title')).toBe('alice open');
    expect((await call('tok-bob', { method: 'PATCH', path: '/api/orders/3', body: { title: 'renamed' } })).statusCode).toBe(200);
    expect((await Orders.findByPk(3))?.get('title')).toBe('renamed');
  });

  it('delete outside scope is 404 and the row stays; inside scope deletes', async () => {
    const Orders = state.Orders as ModelStatic<Model>;
    expect((await call('tok-alice', { method: 'DELETE', path: '/api/orders/3' })).statusCode).toBe(404);
    expect(await Orders.findByPk(3)).not.toBeNull();
    expect((await call('tok-bob', { method: 'DELETE', path: '/api/orders/4' })).statusCode).toBe(200);
    expect(await Orders.findByPk(4)).toBeNull();
  });

  it('a routine with a record scope is refused (no scope can be merged into its SQL)', async () => {
    const reply = await call('tok-alice', { method: 'POST', path: '/api/orders/routine', body: {} });
    expect(reply.statusCode).toBe(403);
  });
});

describe('Data API caches do not carry rows between users', () => {
  it('a cached scoped list for one user is not served to another', async () => {
    const first = await viaHttp('tok-alice', { method: 'GET', path: '/api/orders' });
    expect(ids(first)).toEqual([1]);
    const second = await viaAssistant('tok-bob', { method: 'GET', path: '/api/orders' });
    expect(ids(second)).toEqual([3, 4]);
    // Alice again: served from her own cache entry, still only her row.
    expect(ids(await viaHttp('tok-alice', { method: 'GET', path: '/api/orders' }))).toEqual([1]);
  });

});

/**
 * Pivot runs through the executor the way a dashboard domain (and the assistant's
 * query_dashboard_domain) calls it: the spec as the body, the signed-in user as the actor.
 */
describe('Data API pivot as a regular user', () => {
  const spec = { rows: [{ field: 'owner_id' }], measures: [{ field: 'id', aggregation: 'count' }] };
  const pivotAs = async (token: string) => {
    const user = USERS[token]!;
    const executor = new DataApiExecutor({ getDataSources: () => [{ id: 'ds_scope', name: 'scope', type: 'SQLite' } as never] });
    const result = await executor.execute({
      edgeApiDefinitionId: DEFINITION.id,
      operationId: 'op_pivot',
      body: spec,
      actorUserId: user.userId,
      actorEmail: user.email,
      actorRoles: user.roles,
      actorIsAdmin: user.roles.includes('ADMIN'),
    });
    return (result.data as { rowAxis: { members: Array<{ key: string }> } }).rowAxis.members.map((member) => String(member.key));
  };

  it('totals only the rows in scope, with defaultWhere applied', async () => {
    expect(await pivotAs('tok-alice')).toEqual(['7']);
    expect(await pivotAs('tok-admin')).toEqual(['7', '8']);
  });

  it('the result cache is per user even when scope memberships hash the same', async () => {
    expect(await pivotAs('tok-alice')).toEqual(['7']);
    expect(await pivotAs('tok-bob')).toEqual(['8']);
  });
});

describe('ADMIN and DEVELOPER bypass row scope (record-policy.md)', () => {
  it.each(['tok-admin', 'tok-dev'])('%s sees every non-archived row', async (token) => {
    const reply = await viaHttp(token, { method: 'GET', path: '/api/orders' });
    expect(ids(reply)).toEqual([1, 3, 4]);
  });

  it('the scoped routine is not refused for an admin', async () => {
    const reply = await viaHttp('tok-admin', { method: 'POST', path: '/api/orders/routine', body: {} });
    expect(reply.statusCode).not.toBe(403);
  });
});
