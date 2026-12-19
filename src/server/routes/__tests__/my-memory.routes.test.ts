import http from 'http';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as repository from '../../domain/ai/userMemoryRepository';
import { getUserMemoryModel } from '../../domain/ai/userMemorySequelizeModels';
import { createUserMemoryService } from '../../services/ai/userMemory.service';

vi.mock('../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../middleware/auth.middleware')>()),
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }
    next();
  },
}));

/** #31 decision 22 — My assistant memory routes: every signed-in user, the caller's memory only. */
describe('my-memory.routes', () => {
  let server: http.Server;
  let baseUrl = '';
  let sequelize: Sequelize;
  const service = createUserMemoryService(repository);

  beforeAll(async () => {
    sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    repository.configureUserMemorySequelizeForTests(sequelize);
    await getUserMemoryModel(sequelize).sync();

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const userId = Number(req.header('x-test-user') ?? 0);
      if (userId > 0) req.auth = { userId, email: `u${userId}@example.test`, role: 'STAFF', roles: ['STAFF'] };
      next();
    });
    const { mountMyMemoryRoutes } = await import('../my-memory.routes');
    mountMyMemoryRoutes(app, { service: () => service });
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
    repository.configureUserMemorySequelizeForTests(null);
    await sequelize.close();
  });

  beforeEach(async () => {
    await getUserMemoryModel(sequelize).destroy({ where: {} });
  });

  const call = (method: string, path: string, user: number, body?: unknown) => fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': String(user) } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  it('needs a signed-in user', async () => {
    expect((await call('GET', '/api/ai/my-memory', 0)).status).toBe(401);
  });

  it('a regular user adds, lists and deletes their own memories', async () => {
    const added = await call('POST', '/api/ai/my-memory', 7, { text: 'Answer me briefly' });
    expect(added.status).toBe(201);
    const { item } = await added.json() as { item: { id: number; source: string } };
    expect(item.source).toBe('user');

    const again = await call('POST', '/api/ai/my-memory', 7, { text: 'answer me briefly' });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ created: false });

    const list = await (await call('GET', '/api/ai/my-memory', 7)).json() as { items: unknown[]; limit: number };
    expect(list).toMatchObject({ totalCount: 1, limit: 200 });

    expect((await call('DELETE', `/api/ai/my-memory/${item.id}`, 7)).status).toBe(200);
    expect(await (await call('GET', '/api/ai/my-memory', 7)).json()).toMatchObject({ items: [] });
  });

  it('user A cannot see or delete user B\'s memories', async () => {
    const bobItem = (await (await call('POST', '/api/ai/my-memory', 8, { text: 'Bob prefers tables' })).json() as { item: { id: number } }).item;
    await call('POST', '/api/ai/my-memory', 7, { text: 'Alice prefers charts' });

    const aliceList = await (await call('GET', '/api/ai/my-memory', 7)).json() as { items: Array<{ text: string }> };
    expect(aliceList.items.map((entry) => entry.text)).toEqual(['Alice prefers charts']);

    const denied = await call('DELETE', `/api/ai/my-memory/${bobItem.id}`, 7);
    expect(denied.status).toBe(404);
    expect(await denied.json()).toMatchObject({ success: false, code: 'not_found' });

    expect(await (await call('DELETE', '/api/ai/my-memory', 7)).json()).toMatchObject({ deletedCount: 1 });
    const bobList = await (await call('GET', '/api/ai/my-memory', 8)).json() as { items: Array<{ text: string }> };
    expect(bobList.items.map((entry) => entry.text)).toEqual(['Bob prefers tables']);
  });

  it('refuses secrets, personal numbers and a bad body with a code', async () => {
    const secret = await call('POST', '/api/ai/my-memory', 7, { text: 'my password is hunter2' });
    expect(secret.status).toBe(400);
    expect(await secret.json()).toMatchObject({ success: false, code: 'secret' });
    expect(await (await call('POST', '/api/ai/my-memory', 7, { text: 'phone 09123456789' })).json()).toMatchObject({ code: 'personal' });
    expect((await call('POST', '/api/ai/my-memory', 7, { text: 'x', userId: 8 })).status).toBe(400);
    expect((await call('DELETE', '/api/ai/my-memory/abc', 7)).status).toBe(400);
    expect(await (await call('GET', '/api/ai/my-memory', 7)).json()).toMatchObject({ items: [] });
  });
});
