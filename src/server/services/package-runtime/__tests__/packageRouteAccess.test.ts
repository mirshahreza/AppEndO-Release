import { Router, type RequestHandler } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ modules: [] as unknown[] }));
vi.mock('../packageServerModuleRuntime.service', () => ({
  ensurePackageServerModulesCurrent: async () => undefined,
  getLoadedPackageServerModules: () => holder.modules,
}));

import { createBuiltInRouteGuard } from '../../../middleware/builtInFunctionAccess.middleware';
import { requireAuth, requireRole } from '../../../middleware/auth.middleware';
import { createRouteAccessChecker } from '../../api-catalog/routeAccess';

const done: RequestHandler = (_req, res) => { res.json({}); };
const user = (...roles: string[]) => ({ isAdmin: roles.includes('ADMIN'), isAuthenticated: true, userId: 7, roles });
const check = createRouteAccessChecker(async () => []);
const reach = (method: 'GET' | 'POST', path: string, ...roles: string[]) => check({ method, path }, user(...roles));

/** #203 — the assistant finds an operation of a package only for users its own route lets in. */
describe('who an operation of a package server module is for', () => {
  beforeEach(() => {
    const router = Router();
    router.get('/api/shop/orders/:id', requireAuth, done);
    router.post('/api/shop/orders/:id', requireAuth, requireRole('CLERK'), done);
    router.get('/api/shop/open', done);
    const admin = Router();
    admin.get('/runs', done);
    router.use('/api/shop-admin', requireAuth, requireRole('ADMIN'), admin);
    const guarded = Router();
    guarded.use(createBuiltInRouteGuard('AUDITOR'));
    guarded.get('/list', done);
    router.use('/api/audit', guarded);
    holder.modules = [{ router: null }, { router }];
  });

  it('follows the guards in front of the route', async () => {
    expect(await reach('GET', '/api/shop/orders/:orderId', 'USER')).toBe(true);
    expect(await reach('POST', '/api/shop/orders/:id', 'USER')).toBe(false);
    expect(await reach('POST', '/api/shop/orders/:id', 'clerk')).toBe(true);
  });

  it('follows guards on the router and on its mount path, only below that path', async () => {
    expect(await reach('GET', '/api/shop-admin/runs', 'USER')).toBe(false);
    expect(await reach('GET', '/api/audit/list', 'USER')).toBe(false);
    expect(await reach('GET', '/api/audit/list', 'AUDITOR')).toBe(true);
  });

  it('keeps a route without a known guard, and an unknown route, for admins', async () => {
    for (const path of ['/api/shop/open', '/api/shop/none']) {
      expect(await reach('GET', path, 'USER')).toBe(false);
      expect(await reach('GET', path, 'ADMIN')).toBe(true);
    }
    expect(await check({ method: 'GET', path: '/api/shop/orders/:id' }, { ...user(), isAuthenticated: false })).toBe(false);
  });
});
