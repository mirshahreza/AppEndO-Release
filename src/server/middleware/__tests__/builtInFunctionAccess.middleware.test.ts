import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveMock, ensureLoadedMock } = vi.hoisted(() => ({
  resolveMock: vi.fn(),
  ensureLoadedMock: vi.fn(async () => undefined),
}));

vi.mock('../../services/builtinFunctionRegistry.service', () => ({
  builtinFunctionRegistry: {
    ensureLoaded: ensureLoadedMock,
    resolve: (...args: unknown[]) => resolveMock(...args),
  },
}));

import type { FunctionAccessControl } from '../../../shared/api/contracts/server-functions/accessControl';
import { createBuiltInRouteGuard } from '../builtInFunctionAccess.middleware';

const createResponse = () => {
  const res = {
    statusCode: 200,
    headersSent: false,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    send(payload: unknown) {
      this.body = payload;
      return this;
    },
    on: vi.fn(),
  } as unknown as Response;
  return res;
};

describe('createBuiltInRouteGuard', () => {
  beforeEach(() => {
    resolveMock.mockReset();
    ensureLoadedMock.mockClear();
  });

  it('allows catalogued routes when accessControl permits the caller', async () => {
    resolveMock.mockReturnValue({
      record: {
        method: 'GET',
        path: '/api/users',
        accessControl: {
          accessMode: 'specific',
          allowRoles: ['DEVELOPER'],
          allowUsers: [],
          denyRoles: [],
          denyUsers: [],
        },
      },
    });

    const req = {
      method: 'GET',
      originalUrl: '/api/users',
      auth: { userId: 1, email: 'dev@append.os', role: 'DEVELOPER', roles: ['DEVELOPER'] },
    } as Request;
    const res = createResponse();
    const next = vi.fn() as NextFunction;

    await createBuiltInRouteGuard('ADMIN')(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(200);
  });

  it('falls back to admin-only guard for routes outside the catalog', async () => {
    resolveMock.mockReturnValue(null);

    const req = {
      method: 'POST',
      originalUrl: '/api/users/1/change-password',
      auth: { userId: 1, email: 'user@append.os', role: 'USER', roles: ['USER'] },
    } as Request;
    const res = createResponse();
    const next = vi.fn() as NextFunction;

    await createBuiltInRouteGuard('ADMIN')(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  /** #327 A1, A2 — the code default holds; an access list opens a route only to those it names. */
  const acl = (patch: Partial<FunctionAccessControl>): FunctionAccessControl => ({
    accessMode: 'specific', allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [], ...patch,
  });
  const run = async (input: {
    guard: ReturnType<typeof createBuiltInRouteGuard>;
    method?: string;
    url: string;
    roles?: string[] | null;
    accessControl?: FunctionAccessControl | 'undeclared';
  }): Promise<number> => {
    const method = input.method ?? 'GET';
    resolveMock.mockReturnValue(input.accessControl === undefined ? null : {
      record: {
        method,
        path: input.url,
        accessControl: input.accessControl === 'undeclared' ? acl({}) : input.accessControl,
        accessControlDeclared: input.accessControl !== 'undeclared',
      },
    });
    const req = {
      method,
      originalUrl: input.url,
      header: () => undefined,
      ...(input.roles === null ? {} : { auth: { userId: 7, email: 'u@example.com', role: '', roles: input.roles ?? ['STAFF'] } }),
    } as unknown as Request;
    const res = createResponse();
    const next = vi.fn() as NextFunction;
    await input.guard(req, res, next);
    return vi.mocked(next).mock.calls.length > 0 ? 200 : res.statusCode;
  };

  it('asks for a session even where the default is any signed-in user', async () => {
    const guard = createBuiltInRouteGuard('authenticated');
    expect(await run({ guard, url: '/api/profile', roles: null })).toBe(401);
    expect(await run({ guard, url: '/api/profile', roles: null, accessControl: acl({ accessMode: 'public' }) })).toBe(401);
    expect(await run({ guard, url: '/api/profile' })).toBe(200);
  });

  it('keeps the code roles where the metadata sets no access list', async () => {
    const guard = createBuiltInRouteGuard('ADMIN');
    expect(await run({ guard, url: '/api/roles', accessControl: 'undeclared' })).toBe(403);
    expect(await run({ guard, url: '/api/roles', accessControl: 'undeclared', roles: ['ADMIN'] })).toBe(200);
  });

  it('does not let a mode alone lift the code roles', async () => {
    const guard = createBuiltInRouteGuard('ADMIN');
    for (const accessMode of ['public', 'authenticated'] as const) {
      // eslint-disable-next-line no-await-in-loop
      expect(await run({ guard, url: '/api/users', accessControl: acl({ accessMode }) })).toBe(403);
    }
  });

  it('still lets an admin hand a function to a custom role or a user', async () => {
    const guard = createBuiltInRouteGuard('ADMIN');
    expect(await run({ guard, url: '/api/users', accessControl: acl({ allowRoles: ['STAFF'] }) })).toBe(200);
    expect(await run({ guard, url: '/api/users', accessControl: acl({ allowUsers: ['7'] }) })).toBe(200);
    expect(await run({ guard, url: '/api/users', accessControl: acl({ allowRoles: ['SALES'] }) })).toBe(403);
  });

  it.each([
    ['PUT', '/api/users/7/roles'],
    ['PUT', '/api/users/7/roles/'],
    ['POST', '/api/settings'],
    ['GET', '/api/settings/security'],
    ['GET', '/api/file-manager/content?scope=project'],
    ['PUT', '/api/functions/entity-access/role/STAFF'],
    ['POST', '/api/sql-console/scripts'],
    ['PUT', '/api/api-catalog/connection-families/x/admin-secret'],
  ])('never hands %s %s to anyone outside ADMIN and DEVELOPER', async (method, url) => {
    const guard = createBuiltInRouteGuard('ADMIN');
    const accessControl = acl({ allowRoles: ['STAFF', 'DEVELOPER'], allowUsers: ['7'] });
    expect(await run({ guard, method, url, accessControl })).toBe(403);
    expect(await run({ guard, method, url, accessControl, roles: ['DEVELOPER'] })).toBe(200);
  });
});
