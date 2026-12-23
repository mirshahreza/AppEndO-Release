import http from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const builders = vi.hoisted(() => ({ clientComponents: true, serverFunctions: true }));
vi.mock('../../db/studioToolsSettingsStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformStudioToolsConfig: () => ({ enabled: true, items: {}, builders }),
}));

vi.mock('../../middleware/builtInFunctionAccess.middleware', () => ({
  createBuiltInRouteGuard: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

/** Every handler answers 200, so only the gate can refuse. */
const openController = vi.hoisted(() => () => new Proxy({}, {
  get: () => (_req: unknown, res: { json: (body: unknown) => void }) => res.json({ success: true }),
}));
vi.mock('../../controllers/component-designer.controller', () => ({ ComponentDesignerController: function () { return openController(); } }));
vi.mock('../../controllers/functions.controller', () => ({ FunctionsController: function () { return openController(); } }));

const DESIGNER_AUTHORING = [
  'POST /drafts', 'PUT /drafts/1', 'DELETE /drafts/1', 'POST /drafts/1/publish', 'POST /drafts/1/rollback',
  'POST /drafts/1/staging-preview', 'POST /drafts/1/comments', 'POST /drafts/1/comments/2/resolve',
  'POST /shells/duplicate', 'PUT /folder-permissions', 'POST /connectors', 'PUT /connectors/1', 'DELETE /connectors/1',
  'POST /connectors/1/upload-file',
];
const DESIGNER_OPEN = [
  'GET /drafts', 'GET /drafts/by-path', 'GET /drafts/1', 'GET /connectors', 'GET /connectors/1/query',
  'POST /connectors/1/query', 'POST /export', 'POST /preview/runtime',
];
const FUNCTION_AUTHORING = ['POST /', 'PUT /a.b', 'DELETE /a.b', 'PUT /builtin/a.b', 'PUT /package/a.b'];

describe('builder area switches on the authoring routes', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      Object.assign(req, { auth: { userId: 1, username: 'admin', roles: ['ADMIN'] } });
      next();
    });
    const { mountComponentDesignerRoutes } = await import('../component-designer.routes');
    const { mountFunctionsRoutes } = await import('../functions.routes');
    mountComponentDesignerRoutes(app, {} as never);
    mountFunctionsRoutes(app, { discoverSystemRoutes: async () => [] });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => { server.close(() => resolve()); }));

  beforeEach(() => Object.assign(builders, { clientComponents: true, serverFunctions: true }));

  const statuses = async (prefix: string, calls: string[]) => Promise.all(calls.map(async (call) => {
    const [method, path] = call.split(' ');
    const response = await fetch(`${baseUrl}${prefix}${path}`, { method });
    return `${call} ${response.status}`;
  }));
  const all = (calls: string[], status: number) => calls.map((call) => `${call} ${status}`);

  it('lets everything through when both areas are on', async () => {
    expect(await statuses('/api/component-designer', [...DESIGNER_AUTHORING, ...DESIGNER_OPEN]))
      .toEqual(all([...DESIGNER_AUTHORING, ...DESIGNER_OPEN], 200));
    expect(await statuses('/api/functions', FUNCTION_AUTHORING)).toEqual(all(FUNCTION_AUTHORING, 200));
  });

  it('refuses component authoring only, and keeps the shared paths open', async () => {
    builders.clientComponents = false;
    expect(await statuses('/api/component-designer', DESIGNER_AUTHORING)).toEqual(all(DESIGNER_AUTHORING, 403));
    expect(await statuses('/api/component-designer', DESIGNER_OPEN)).toEqual(all(DESIGNER_OPEN, 200));
    expect(await statuses('/api/functions', FUNCTION_AUTHORING)).toEqual(all(FUNCTION_AUTHORING, 200));
  });

  it('refuses function authoring only, and keeps the list open', async () => {
    builders.serverFunctions = false;
    expect(await statuses('/api/functions', FUNCTION_AUTHORING)).toEqual(all(FUNCTION_AUTHORING, 403));
    expect(await statuses('/api/functions', ['GET /'])).toEqual(['GET / 200']);
    expect(await statuses('/api/component-designer', DESIGNER_AUTHORING)).toEqual(all(DESIGNER_AUTHORING, 200));
    const refused = await fetch(`${baseUrl}/api/functions`, { method: 'POST' });
    await expect(refused.json()).resolves.toMatchObject({ success: false, code: 'builder_area_off', area: 'serverFunctions' });
  });
});
