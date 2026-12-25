import express, { type Express, type RequestHandler } from 'express';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { requireRecentAuth } from '../../middleware/requireRecentAuth';
import { mountAuthRoutes } from '../auth.routes';
import { mountDataSourcesRoutes } from '../data-sources.routes';
import { mountLibrariesRoutes } from '../libraries.routes';
import { mountPackagesRoutes } from '../packages.routes';
import { mountSettingsRoutes } from '../settings.routes';
import { mountUsersRoutes } from '../users.routes';

/** #327 M2 — the list of the specification. A route that loses its check fails here. */
const ALWAYS = [
  'POST /api/auth/login-as/:id',
  'POST /api/auth/private-vertical/member-portal-login-as',
  'POST /api/auth/identity-providers',
  'PUT /api/auth/identity-providers/:id',
  'DELETE /api/auth/identity-providers/:id',
  'PUT /api/users/:id/roles',
  'POST /api/users/:id/change-password',
  'PATCH /api/users/:id/lock',
  'PATCH /api/users/:id/unlock',
  'PATCH /api/users/:id/locked',
  'DELETE /api/users/:id/second-factor',
  'POST /api/settings/',
  'PUT /api/settings/security',
  'POST /api/settings/transfer/export',
  'POST /api/settings/transfer/import',
  'GET /api/settings/export/platform',
  'POST /api/settings/import/platform',
  'POST /api/data-sources/',
  'PUT /api/data-sources/:id/read-only-access',
  'DELETE /api/data-sources/:id/read-only-access',
  'POST /api/libraries/install',
  'POST /api/libraries/upgrade',
  'POST /api/packages/:id/install',
  'POST /api/packages/:id/reinstall',
  'POST /api/packages/:id/deployment/apply',
  'POST /api/packages/market/:id/install',
];

type Layer = {
  handle: RequestHandler & { stack?: Layer[] };
  regexp: RegExp;
  route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: RequestHandler }> };
};

const routes = new Map<string, RequestHandler[]>();

describe('routes that need a recent sign-in (#327)', () => {
  beforeAll(() => {
    const app: Express = express();
    const deps = { settingsPath: 'none.json' } as never;
    mountAuthRoutes(app);
    mountUsersRoutes(app);
    mountSettingsRoutes(app, deps);
    mountDataSourcesRoutes(app, deps);
    mountLibrariesRoutes(app);
    mountPackagesRoutes(app, deps);
    const prefixOf = (regexp: RegExp): string => regexp.source.replace(/^\^|\\\/\?\(\?=\\\/\|\$\)$/g, '').replace(/\\/g, '');
    for (const layer of (app as unknown as { _router: { stack: Layer[] } })._router.stack) {
      for (const inner of layer.handle.stack ?? []) {
        for (const method of Object.keys(inner.route?.methods ?? {})) {
          routes.set(`${method.toUpperCase()} ${prefixOf(layer.regexp)}${inner.route!.path}`, inner.route!.stack.map((item) => item.handle));
        }
      }
    }
  });

  it.each(ALWAYS)('%s', (route) => {
    expect(routes.get(route)).toContain(requireRecentAuth);
  });

  const passesWithoutRecentAuth = (route: string, body: object): boolean => {
    const next = vi.fn();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    routes.get(route)![0]!({ body, headers: {}, auth: { userId: 1 } } as never, res as never, next);
    expect(next.mock.calls.length + res.json.mock.calls.length).toBe(1);
    return next.mock.calls.length === 1;
  };

  it('asks in forms that save several things only for the sensitive ones', () => {
    expect(passesWithoutRecentAuth('PUT /api/users/:id', { firstname: 'A' })).toBe(true);
    expect(passesWithoutRecentAuth('PUT /api/users/:id', { roles: ['ADMIN'] })).toBe(false);
    expect(passesWithoutRecentAuth('PUT /api/users/:id', { password: 'x' })).toBe(false);
    expect(passesWithoutRecentAuth('POST /api/users/', { username: 'a', roles: [] })).toBe(true);
    expect(passesWithoutRecentAuth('POST /api/users/', { username: 'a', role: 'ADMIN' })).toBe(false);
    expect(passesWithoutRecentAuth('PUT /api/data-sources/:id', { name: 'A' })).toBe(true);
    expect(passesWithoutRecentAuth('PUT /api/data-sources/:id', { name: 'A', host: 'other' })).toBe(false);
  });
});
