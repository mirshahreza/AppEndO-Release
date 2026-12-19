import http from 'http';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAiAgentTraceModel,
  getAiChatSessionModel,
} from '../../domain/ai/aiControlPlaneSequelizeModels';
import { getStoredFileModel } from '../../domain/files/storedFileSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../domain/record-events/recordEventSequelizeModels';
import { configureAgentRunsSequelizeForTests } from '../../services/ai/agentRuns';
import { configureChatExportSequelizeForTests } from '../../services/ai/chatExport.service';
import { configureChatSessionPurgeForTests } from '../../services/ai/chatSessionPurge.service';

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

/** #31 decision 27 — delete and export one's own chats: every signed-in user, the caller's chats only. */
describe('my-chats.routes', () => {
  let server: http.Server;
  let baseUrl = '';
  let sequelize: Sequelize;

  beforeAll(async () => {
    resetRecordEventModelCacheForTests();
    sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    configureRecordEventSequelizeForTests(sequelize);
    configureAgentRunsSequelizeForTests(sequelize);
    await ensureRecordEventTables(sequelize);
    for (const model of [
      getAiChatSessionModel(sequelize),
      getAiAgentRunModel(sequelize),
      getAiAgentTraceModel(sequelize),
      getAiAgentApplySnapshotModel(sequelize),
      getStoredFileModel(sequelize),
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await model.sync();
    }
    configureChatSessionPurgeForTests({
      sequelize,
      deleteApprovalRecords: async () => 0,
      deleteFiles: async () => 0,
    });
    configureChatExportSequelizeForTests(sequelize);

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const userId = Number(req.header('x-test-user') ?? 0);
      if (userId > 0) req.auth = { userId, email: `u${userId}@example.test`, role: 'STAFF', roles: ['STAFF'] };
      next();
    });
    const { mountMyChatsRoutes } = await import('../my-chats.routes');
    mountMyChatsRoutes(app);
    // Stands in for the /api/ai routers mounted after it (tested in ai.routes.audience.test.ts).
    app.use('/api/ai', (_req, res) => { res.status(418).json({ success: false, error: 'Next router.' }); });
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
    configureChatSessionPurgeForTests(null);
    configureChatExportSequelizeForTests(null);
    configureRecordEventSequelizeForTests(null);
    configureAgentRunsSequelizeForTests(null);
    resetRecordEventModelCacheForTests();
    await sequelize.close();
  });

  beforeEach(async () => {
    await getAiChatSessionModel(sequelize).destroy({ where: {} });
    await getAiAgentRunModel(sequelize).destroy({ where: {} });
  });

  const createSession = async (userId: number, title: string): Promise<number> => {
    const row = await getAiChatSessionModel(sequelize).create({
      userId: String(userId),
      title,
      modelId: null,
      messagesJson: JSON.stringify([{ role: 'user', content: `hello from ${title}` }, { role: 'assistant', content: 'hi' }]),
      messageCount: 2,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      agentCapabilityScopeJson: null,
      contextHistorySummary: null,
      deletedAt: null,
    });
    return Number(row.get('id'));
  };

  const call = (method: string, path: string, user: number) => fetch(`${baseUrl}${path}`, {
    method,
    headers: user ? { 'x-test-user': String(user) } : {},
  });

  it('needs a signed-in user', async () => {
    expect((await call('DELETE', '/api/ai/chats', 0)).status).toBe(401);
    expect((await call('GET', '/api/ai/chats/export', 0)).status).toBe(401);
  });

  it('serves only delete and export: the rest of /api/ai/chats goes on to mountAiRoutes', async () => {
    const mine = await createSession(7, 'mine');
    expect((await call('GET', '/api/ai/chats', 7)).status).toBe(418);
    expect((await call('GET', `/api/ai/chats/${mine}`, 7)).status).toBe(418);
    expect((await call('PUT', `/api/ai/chats/${mine}`, 7)).status).toBe(418);
    expect((await call('POST', '/api/ai/chats', 7)).status).toBe(418);
  });

  it('a regular user deletes their own chat; another user\'s chat answers 404 and stays', async () => {
    const mine = await createSession(7, 'mine');
    const bobs = await createSession(8, 'bobs');

    const denied = await call('DELETE', `/api/ai/chats/${bobs}`, 7);
    expect(denied.status).toBe(404);
    expect(await getAiChatSessionModel(sequelize).count({ where: { id: String(bobs) } })).toBe(1);

    expect((await call('DELETE', `/api/ai/chats/${mine}`, 7)).status).toBe(200);
    expect(await getAiChatSessionModel(sequelize).count({ where: { id: String(mine) } })).toBe(0);
    expect((await call('DELETE', '/api/ai/chats/abc', 7)).status).toBe(400);
  });

  it('refuses to delete a chat whose run waits for approval', async () => {
    const mine = await createSession(7, 'waiting');
    await getAiAgentRunModel(sequelize).create({
      runKey: '33333333-3333-4333-8333-333333333333',
      userId: '7',
      chatSessionId: String(mine),
      trigger: 'chat',
      status: 'waiting_approval',
      resumeState: '{}',
    });
    expect((await call('DELETE', `/api/ai/chats/${mine}`, 7)).status).toBe(409);
    expect(await getAiChatSessionModel(sequelize).count({ where: { id: String(mine) } })).toBe(1);
  });

  it('deletes all of the caller\'s chats only', async () => {
    await createSession(7, 'a1');
    await createSession(7, 'a2');
    await createSession(8, 'b1');
    const response = await call('DELETE', '/api/ai/chats', 7);
    expect(await response.json()).toEqual({ success: true, deletedCount: 2, skippedActiveCount: 0 });
    expect(await getAiChatSessionModel(sequelize).count()).toBe(1);
  });

  it('exports the caller\'s chats as JSON or Markdown, and one chat only for its owner', async () => {
    const mine = await createSession(7, 'Alice chat');
    const bobs = await createSession(8, 'Bob chat');

    const json = await call('GET', '/api/ai/chats/export', 7);
    expect(json.status).toBe(200);
    expect(json.headers.get('content-type')).toContain('application/json');
    expect(json.headers.get('content-disposition')).toContain('attachment');
    const body = await json.json() as { sessions: Array<{ title: string }> };
    expect(body.sessions.map((session) => session.title)).toEqual(['Alice chat']);

    const markdown = await call('GET', `/api/ai/chats/${mine}/export?format=md`, 7);
    expect(markdown.headers.get('content-type')).toContain('text/markdown');
    const text = await markdown.text();
    expect(text).toContain('## Alice chat');
    expect(text).toContain('hello from Alice chat');

    expect((await call('GET', `/api/ai/chats/${bobs}/export`, 7)).status).toBe(404);
    expect((await call('GET', '/api/ai/chats/export?format=pdf', 7)).status).toBe(400);
  });
});
