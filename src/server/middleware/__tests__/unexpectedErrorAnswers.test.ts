import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../config/env';
import { builtinFunctionRegistry } from '../../services/builtinFunctionRegistry.service';
import { createBuiltInRouteGuard } from '../builtInFunctionAccess.middleware';
import { createBuiltInRuntimePolicyMiddleware } from '../builtInFunctionRuntime.middleware';
import { requireUsersListAccess } from '../usersListAccess.middleware';

/** #327 L11 — what a production client reads when one of these guards breaks. */
describe('guards that break', () => {
  const leak = new Error("Login failed for user 'svc_app' on db.internal");
  const wasProduction = env.isProduction;
  beforeEach(() => {
    env.isProduction = true;
    vi.spyOn(builtinFunctionRegistry, 'ensureLoaded').mockRejectedValue(leak);
    vi.spyOn(builtinFunctionRegistry, 'resolve').mockImplementation(() => { throw leak; });
  });
  afterEach(() => {
    env.isProduction = wasProduction;
    vi.restoreAllMocks();
  });

  it.each<[string, RequestHandler]>([
    ['route access', createBuiltInRouteGuard('authenticated')],
    ['runtime policy', createBuiltInRuntimePolicyMiddleware()],
    ['users list access', requireUsersListAccess as RequestHandler],
  ])('%s answers 500 without the text of the error', async (_name, guard) => {
    const req = {
      method: 'GET', originalUrl: '/api/users', url: '/api/users', headers: {}, cookies: {}, requestId: 'req-1',
      header: () => undefined, get: () => undefined, auth: { userId: 1, role: 'STAFF', roles: ['STAFF'] },
      builtinFunctionRecord: new Proxy({}, { get: () => { throw leak; } }),
    };
    const answer = await new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const res = {
        req, headersSent: false, statusCode: 200,
        status(code: number) { this.statusCode = code; return this; },
        json(body: unknown) { resolve({ status: this.statusCode, body }); return this; },
      };
      const next: NextFunction = () => { reject(new Error('passed')); };
      void guard(req as unknown as Request, res as unknown as Response, next);
    });
    expect(answer.status).toBe(500);
    expect(answer.body).toMatchObject({ success: false, requestId: 'req-1' });
    expect(JSON.stringify(answer.body)).not.toMatch(/svc_app|internal/);
  });
});
