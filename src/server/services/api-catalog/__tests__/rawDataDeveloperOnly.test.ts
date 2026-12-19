/**
 * #31 decision 14 — regular users query data only through user-scoped layers (operations, Data
 * API, PivotSpec). Raw SQL and direct table reads stay ADMIN / DEVELOPER only, on the server: the
 * assistant's tools, the operation catalog's visibility, and the HTTP routes.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPhase1ToolRegistry } from '../../../../core/ai/tools/ToolRegistry';
import { registerBuiltinCapabilityPacks } from '../../ai/mcp/builtin';
import {
  RAW_DATA_TOOL_NAMES,
  principalMayUseRawData,
} from '../../../../shared/api/contracts/ai/rawDataAccess';
import { createRouteAccessChecker, isRawDataRoutePath } from '../routeAccess';
import { checkOperationVisibility } from '../operationRegistry';
import { BUILT_IN_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';
import { DATA_BUILDER_OPERATIONS } from '../../../routes/data-builders.routes.descriptions';
import { DATA_INTEGRATION_OPERATIONS } from '../../../routes/data-integration.routes.descriptions';
import { STUDIO_BUILDER_OPERATIONS } from '../../../routes/studio-builders.routes.descriptions';
import type { FunctionDocAccessPrincipal } from '../../../../shared/api/openapi/buildManagedFunctionOpenApi';

vi.mock('../../data-api/edgeApiStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeApiStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeModelStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeModelStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeModelStudioMetaStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeModelStudioMetaStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeCapabilityDeleteCleanup', () => ({
  reconcileDeletedEdgeCapabilities: vi.fn(),
}));

const REGULAR: FunctionDocAccessPrincipal = { isAdmin: false, roles: ['STAFF'], userId: 7, isAuthenticated: true };
const DEVELOPER: FunctionDocAccessPrincipal = { isAdmin: false, roles: ['DEVELOPER'], userId: 2, isAuthenticated: true };
const ADMIN: FunctionDocAccessPrincipal = { isAdmin: true, roles: ['ADMIN'], userId: 1, isAuthenticated: true };

describe('raw data tools (assistant tool layer)', () => {
  const buildRegistry = () => {
    const registry = createPhase1ToolRegistry('agent', ['data']);
    registerBuiltinCapabilityPacks(registry, ['appendo-data']);
    return registry;
  };

  it('covers the SQL, schema and Data API try tools, and every one is registered by the data pack', () => {
    expect([...RAW_DATA_TOOL_NAMES].sort()).toEqual(['data_api_try', 'describe_schema', 'list_data_sources', 'query_readonly']);
    const registry = buildRegistry();
    for (const name of RAW_DATA_TOOL_NAMES) {
      expect(registry.getToolSource(name), name).toBe('native');
    }
  });

  it.each(RAW_DATA_TOOL_NAMES)('%s is refused for a regular user and for a run with no user', async (name) => {
    const registry = buildRegistry();
    const args = { dataSourceId: 'ds_x', sql: 'SELECT 1', definitionId: 'ea_x', method: 'GET', path: '/x' };
    const asRegular = await registry.execute(name, args, { docAccessPrincipal: REGULAR });
    expect(asRegular).toEqual(expect.objectContaining({ ok: false, error: 'developer_only' }));
    const noUser = await registry.execute(name, args, {});
    expect(noUser).toEqual(expect.objectContaining({ ok: false, error: 'developer_only' }));
  });

  it.each(RAW_DATA_TOOL_NAMES)('%s runs for DEVELOPER and ADMIN', async (name) => {
    const registry = buildRegistry();
    // An unknown data source / definition: the tool itself answers, the role gate did not refuse.
    const args = { dataSourceId: 'ds_missing_for_test', sql: 'SELECT 1', definitionId: 'ea_missing_for_test', method: 'GET', path: '/x' };
    for (const principal of [DEVELOPER, ADMIN]) {
      const result = await registry.execute(name, args, { docAccessPrincipal: principal });
      expect(result.error, `${name} as ${principal.roles[0]}`).not.toBe('developer_only');
    }
  });

  it('is not offered to a regular user, and is offered to DEVELOPER and ADMIN', () => {
    const registry = buildRegistry();
    const names = (principal: FunctionDocAccessPrincipal | null) => registry
      .listDefinitions({ activePackIds: ['appendo-data'], principal })
      .map((tool) => tool.name);
    expect(names(REGULAR).filter((name) => RAW_DATA_TOOL_NAMES.includes(name))).toEqual([]);
    expect(names(null).filter((name) => RAW_DATA_TOOL_NAMES.includes(name))).toEqual([]);
    // PivotSpec over a dashboard domain is a user-scoped layer: regular users keep it.
    expect(names(REGULAR)).toContain('query_dashboard_domain');
    expect(names(DEVELOPER)).toEqual(expect.arrayContaining(['list_data_sources', 'describe_schema', 'query_readonly']));
    expect(names(ADMIN)).toEqual(expect.arrayContaining(['list_data_sources', 'describe_schema', 'query_readonly']));
  });

  it('role check: ADMIN or DEVELOPER only', () => {
    expect(principalMayUseRawData(REGULAR)).toBe(false);
    expect(principalMayUseRawData(null)).toBe(false);
    expect(principalMayUseRawData({ roles: ['developer'] })).toBe(true);
    expect(principalMayUseRawData(ADMIN)).toBe(true);
  });
});

describe('raw data operations (catalog visibility)', () => {
  // Every route as a discovered system route with default Function Access Control (authenticated).
  const openRouteIndex = async () => [...DATA_BUILDER_OPERATIONS, ...DATA_INTEGRATION_OPERATIONS, ...STUDIO_BUILDER_OPERATIONS]
    .flatMap((operation) => operation.routes)
    .map((route, index) => ({
      id: `route-${index}`,
      name: route.path,
      folder: 'system',
      method: route.method,
      path: route.path,
      code: '',
      metadata_json: null,
      test_payload: null,
      engine_type: 'SANDBOX_JS',
      is_built_in: true,
      allowed_roles: [],
    }));

  it('matches the Data Sources, datasheet and Data API try routes only', () => {
    expect(isRawDataRoutePath('/api/data-sources/query/execute')).toBe(true);
    expect(isRawDataRoutePath('/api/data-sources/schema/query/execute')).toBe(true);
    expect(isRawDataRoutePath('/api/data-sources/:id/pivot')).toBe(true);
    expect(isRawDataRoutePath('/api/data-sources')).toBe(true);
    expect(isRawDataRoutePath('/api/data-api/models/:id/datasheet')).toBe(true);
    expect(isRawDataRoutePath('/api/data-api/models/:modelId/datasheet/query')).toBe(true);
    expect(isRawDataRoutePath('/api/data-api/definitions/:id/try')).toBe(true);
    expect(isRawDataRoutePath('/api/data-api/models/:id')).toBe(false);
    expect(isRawDataRoutePath('/api/dashboard-canvas/pages/:pageId/pivot')).toBe(false);
    expect(isRawDataRoutePath('/api/data-sources-extra')).toBe(false);
  });

  it('hides every operation that reads tables directly from a regular user, even with an open route default', async () => {
    const canAccessRoute = createRouteAccessChecker(openRouteIndex as never);
    const catalogState = { enabled: true, attachedCatalogIds: new Set([BUILT_IN_CATALOG_ID]) };
    const rawOperations = [...DATA_BUILDER_OPERATIONS, ...DATA_INTEGRATION_OPERATIONS, ...STUDIO_BUILDER_OPERATIONS]
      .filter((operation) => operation.routes.some((route) => isRawDataRoutePath(route.path)));
    expect(rawOperations.map((operation) => operation.id)).toEqual(
      expect.arrayContaining(['core.dataModels.rows', 'core.dataSources.pivot']),
    );
    for (const operation of rawOperations) {
      const asRegular = await checkOperationVisibility({ operation, principal: REGULAR, catalogState, canAccessRoute });
      expect(asRegular, operation.id).toEqual({ visible: false, reason: 'no_access' });
      for (const principal of [DEVELOPER, ADMIN]) {
        expect((await checkOperationVisibility({ operation, principal, catalogState, canAccessRoute })).visible, operation.id).toBe(true);
      }
    }
  });

  it('leaves user-scoped operations visible to a regular user', async () => {
    const canAccessRoute = createRouteAccessChecker(openRouteIndex as never);
    expect(await canAccessRoute({ method: 'GET', path: '/api/data-api/models/:id' }, REGULAR)).toBe(true);
  });
});

describe('raw SQL HTTP routes refuse a regular user', () => {
  let server: http.Server;
  let baseUrl = '';
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    const { loadAuthSecrets } = await import('../../../config/authSecrets');
    loadAuthSecrets({ accessTokenSecret: 'raw-data-test-access-secret-0123456789', refreshTokenSecret: 'raw-data-test-refresh-secret-0123456789' });
    const { signAccessToken } = await import('../../auth/token.service');
    tokens.regular = signAccessToken({ id: 7, email: 'alice@example.com', role: 'STAFF', roles: ['STAFF'] });
    tokens.editor = signAccessToken({ id: 8, email: 'bob@example.com', role: 'EDITOR', roles: ['EDITOR', 'STAFF'] });

    const { tryAttachAuth } = await import('../../../middleware/auth.middleware');
    const { mountDataSourcesRoutes } = await import('../../../routes/data-sources.routes');
    const { mountServerFunctionRoutes } = await import('../../../routes/server-functions.routes');
    const { mountDataApiRoutes } = await import('../../../routes/data-api.routes');
    const { mountSqlConsoleRoutes } = await import('../../../routes/sql-console.routes');
    const { mountDataSourcePivotRoute } = await import('../../../routes/dashboard-canvas.routes');

    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next: NextFunction) => { tryAttachAuth(req); next(); });
    const edgeDbQuery = vi.fn(async () => { throw new Error('The database must not be reached.'); });
    const settingsPath = 'raw-data-test-settings-does-not-exist.json';
    mountDataSourcePivotRoute(app);
    mountServerFunctionRoutes(app, { edgeDbQuery: edgeDbQuery as never, settingsPath, discoverSystemRoutes: async () => [] });
    mountDataSourcesRoutes(app, { settingsPath, edgeDbQuery: edgeDbQuery as never });
    mountDataApiRoutes(app, { settingsPath, edgeDbQuery: edgeDbQuery as never });
    mountSqlConsoleRoutes(app);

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
  });

  const RAW_ROUTES: Array<[string, string]> = [
    ['POST', '/api/data-sources/query/execute'],
    ['POST', '/api/data-sources/schema/query/execute'],
    ['GET', '/api/data-sources/objects'],
    ['GET', '/api/data-sources'],
    ['POST', '/api/data-sources/ds_1/pivot'],
    ['GET', '/api/data-api/models/em_1/datasheet'],
    ['POST', '/api/data-api/models/em_1/datasheet/query'],
    ['POST', '/api/data-api/definitions/ea_1/try'],
    ['GET', '/api/sql-console/scripts'],
  ];

  it.each(RAW_ROUTES)('%s %s is 403 for a regular user', async (method, path) => {
    for (const token of [tokens.regular!, tokens.editor!]) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        ...(method === 'GET' ? {} : { body: JSON.stringify({ sql: 'SELECT 1', dataSourceId: 'ds_1' }) }),
      });
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });
});
