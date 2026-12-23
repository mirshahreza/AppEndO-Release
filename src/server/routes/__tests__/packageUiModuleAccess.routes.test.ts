import http from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformPageModule, PlatformRouteBinding } from '../../../shared/api/contracts/platform/types';

const page = (pageKey: string, overrides: Partial<PlatformPageModule> = {}): PlatformPageModule => ({
  pageKey,
  title: pageKey,
  loaderKind: 'package',
  loaderRef: `demo:${pageKey}`,
  defaultRoles: ['ADMIN'],
  enabled: true,
  ...overrides,
} as PlatformPageModule);

const managers = { accessMode: 'specific', allowRoles: ['MANAGER'], denyUsers: ['9'] } as PlatformRouteBinding['auth'];

const state = vi.hoisted(() => ({
  pages: [] as unknown[],
  bindings: [] as unknown[],
}));

vi.mock('../../../core/platform-registry/PlatformRegistryFileStore', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  listPageModuleFiles: () => state.pages,
  readPageModuleFile: (key: string) => (state.pages as PlatformPageModule[]).find((item) => item.pageKey === key) ?? null,
  listRouteBindingFiles: () => state.bindings,
}));

vi.mock('../../../core/packages/packagePublicUiAccess', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isAnonymousPackageUiModule: (id: string, key: string) => id === 'demo' && key === 'shared-page',
}));

vi.mock('../../services/packages.service', () => ({
  PackagesService: class {
    async resolveUiModule(packageId: string, key: string) {
      return { contentType: 'text/javascript', body: `// ${packageId}/${key}` };
    }
  },
}));

const { mountPackagesRoutes } = await import('../packages.routes');

describe('package page code follows the access of the page', () => {
  let server: http.Server;
  let baseUrl = '';

  const status = async (url: string, role?: string, userId = 5) => (
    await fetch(`${baseUrl}/api/packages${url}`, {
      headers: role ? { 'x-role': role, 'x-user': String(userId) } : {},
    })
  ).status;

  beforeAll(async () => {
    const app = express();
    app.use((req, _res, next) => {
      const role = req.header('x-role');
      if (role) {
        req.auth = { userId: Number(req.header('x-user')), email: 'u@test', role, roles: [role] } as typeof req.auth;
      }
      next();
    });
    mountPackagesRoutes(app, {} as Parameters<typeof mountPackagesRoutes>[1]);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    state.pages = [page('list'), page('unbound'), page('off', { enabled: false })];
    state.bindings = ['list', 'off'].map((pageKey, index) => ({
      id: index + 1, mountId: 'demo', routePattern: pageKey, pageKey, enabled: true, auth: managers,
    }));
  });

  it('gives the code to a role the page allows, and to ADMIN', async () => {
    expect(await status('/demo/ui/list', 'MANAGER')).toBe(200);
    expect(await status('/demo/ui/list', 'ADMIN')).toBe(200);
  });

  it('refuses another role, a denied user and a visitor', async () => {
    expect(await status('/demo/ui/list', 'EDITOR')).toBe(403);
    expect(await status('/demo/ui/list', 'MANAGER', 9)).toBe(403);
    expect(await status('/demo/ui/list')).toBe(401);
  });

  it('refuses a disabled page, a page with no route, unknown code and another package', async () => {
    for (const url of ['/demo/ui/off', '/demo/ui/unbound', '/demo/ui/internal-part', '/other/ui/list']) {
      expect(await status(url, 'MANAGER'), url).toBe(403);
    }
    expect(await status('/demo/ui/internal-part', 'ADMIN')).toBe(200);
  });

  it('keeps public modules public and every other package route ADMIN only', async () => {
    expect(await status('/demo/ui/shared-page')).toBe(200);
    for (const url of ['/', '/demo', '/demo/download', '/feature-flags']) {
      expect(await status(url, 'MANAGER'), url).toBe(403);
    }
  });
});
