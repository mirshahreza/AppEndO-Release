import http from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../errors/HttpError';
import type { VerifiedQueriesService } from '../../services/api-catalog/verifiedQueries.service';

vi.mock('../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../middleware/auth.middleware')>()),
  requireAuth: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

const service = {
  list: vi.fn(async () => []),
  save: vi.fn(async (input: { questionText: string }) => ({ id: 5, question: { text: input.questionText, culture: 'us' } })),
  update: vi.fn(async (id: number) => ({ id })),
  remove: vi.fn(async () => undefined),
  find: vi.fn(async () => []),
};

/** #31 decision 16 — verified-query routes: admins and developers only. */
describe('verified-queries.routes', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const roles = String(req.header('x-test-roles') ?? '').split(',').filter(Boolean);
      req.auth = { userId: 7, email: 'dev@example.test', role: roles[0] ?? 'STAFF', roles };
      next();
    });
    const { mountVerifiedQueriesRoutes } = await import('../verified-queries.routes');
    mountVerifiedQueriesRoutes(app, { service: () => service as unknown as VerifiedQueriesService });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockClear());
  });

  const call = (method: string, path: string, roles: string, body?: unknown) => fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-roles': roles },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  it('refuses a regular user on every route (403)', async () => {
    for (const [method, path, body] of [
      ['GET', '/api/verified-queries', undefined],
      ['POST', '/api/verified-queries', { questionText: 'sales', answerKind: 'operation', operationId: 'data.sales.pivot' }],
      ['PATCH', '/api/verified-queries/5', { note: 'x' }],
      ['DELETE', '/api/verified-queries/5', undefined],
    ] as const) {
      const response = await call(method, path, 'STAFF', body);
      expect(response.status, `${method} ${path}`).toBe(403);
    }
    expect(service.list).not.toHaveBeenCalled();
    expect(service.save).not.toHaveBeenCalled();
  });

  it('lets a developer save, with the caller passed on', async () => {
    const response = await call('POST', '/api/verified-queries', 'DEVELOPER', {
      questionText: 'sales by month',
      answerKind: 'operation',
      operationId: 'data.sales.pivot',
      operationArguments: { year: 2026 },
    });
    expect(response.status).toBe(201);
    expect(service.save).toHaveBeenCalledWith(
      expect.objectContaining({ questionText: 'sales by month', operationArguments: { year: 2026 } }),
      { userId: 7, principal: expect.objectContaining({ isAdmin: false, roles: ['DEVELOPER'] }) },
    );
  });

  it('refuses a bad body (400) and passes service errors through', async () => {
    expect((await call('POST', '/api/verified-queries', 'ADMIN', { questionText: 'x', answerKind: 'sql' })).status).toBe(400);
    expect((await call('POST', '/api/verified-queries', 'ADMIN', { questionText: 'x', answerKind: 'operation', operationId: 'a', extra: 1 })).status).toBe(400);
    service.remove.mockRejectedValueOnce(new HttpError(404, 'Verified query not found.'));
    const response = await call('DELETE', '/api/verified-queries/9', 'ADMIN');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ success: false, error: 'Verified query not found.' });
  });

  it('lists and edits for an admin', async () => {
    const list = await call('GET', '/api/verified-queries?search=sales', 'ADMIN');
    expect(list.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ userId: 7 }), 'sales');
    const patch = await call('PATCH', '/api/verified-queries/5', 'ADMIN', { id: 5, alternateQuestions: ['revenue by month'] });
    expect(patch.status).toBe(200);
    expect(service.update).toHaveBeenCalledWith(5, { alternateQuestions: ['revenue by month'] }, expect.objectContaining({ userId: 7 }));
  });
});
