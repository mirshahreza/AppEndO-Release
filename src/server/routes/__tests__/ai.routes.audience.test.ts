import fs from 'fs/promises';
import http from 'http';
import os from 'os';
import path from 'path';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAiAgentTraceModel,
  getAiChatSessionModel,
} from '../../domain/ai/aiControlPlaneSequelizeModels';
import { getAgentStopModel } from '../../domain/ai/agentStopSequelizeModels';
import { getStoredFileModel } from '../../domain/files/storedFileSequelizeModels';
import { configureStoredFileSequelizeForTests } from '../../domain/files/storedFileRepository';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../domain/record-events/recordEventSequelizeModels';
import { configureAgentRunsSequelizeForTests, listWaitingAgentRuns } from '../../services/ai/agentRuns';
import { configureFileStoreRootForTests } from '../../services/files/fileStore.service';

const holder = vi.hoisted(() => ({ sequelize: null as unknown }));

vi.mock('../../services/ai/agentOverrides.service', () => ({ refreshAgentOverrides: async () => {} }));
vi.mock('../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../db/controlPlaneSequelize')>()),
  getControlPlaneSequelize: () => holder.sequelize,
}));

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

// No model call: the chat answers and the run ends at once.
vi.mock('../../services/ai.service', () => ({
  AiService: class {
    chat = async () => ({ body: { text: 'hello', modelId: 'm1' } });
    chatStream = async () => ({ body: { text: 'hello', modelId: 'm1', streamed: true } });
  },
}));

vi.mock('../../services/ai/agentRunDriver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/ai/agentRunDriver')>()),
  driveAgentRun: async (run: { publish: (event: Record<string, unknown>) => Promise<void>; end: (status: 'completed') => Promise<void> }) => {
    await run.publish({ type: 'done', text: 'ok' });
    await run.end('completed');
  },
}));

// The approval decision itself is covered in agentRunApprovals.test.ts; here only who may make it.
vi.mock('../../services/ai/agentRunApprovals', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/ai/agentRunApprovals')>();
  const runs = await import('../../services/ai/agentRuns');
  return {
    ...actual,
    decideAgentRunApproval: async (approvalId: string, userId: number) => {
      const waiting = await runs.listWaitingAgentRuns(userId);
      const found = waiting.some((run) => (JSON.parse(run.resumeState) as { pause: { approvals: Array<{ approvalId: string }> } })
        .pause.approvals.some((approval) => approval.approvalId === approvalId));
      return found ? 'decided' : 'not_found';
    },
  };
});

vi.mock('../../services/ai/mcpAccess.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/ai/mcpAccess.service')>();
  const empty = { adminBypass: false, packIds: [], mcpServerIds: [] };
  return {
    ...actual,
    resolveEffectiveMcpAccessForUser: async () => empty,
    clampSessionAgentCapabilityScope: async (_userId: number, scope: unknown) => scope,
    mcpAccessService: {
      ...actual.mcpAccessService,
      getMe: async (userId: number) => ({ body: { success: true, userId, packs: [], mcpServers: [] } }),
    },
  };
});

/**
 * #31 — `/api/ai` for every signed-in user: chat and runs on the caller's own run, chat, file and
 * approval (another user's answers 404), coding routes for developers, settings for admins.
 */
describe('ai.routes — user, developer and admin groups', () => {
  let server: http.Server;
  let baseUrl = '';
  let sequelize: Sequelize;
  let fileRoot = '';
  let settingsDir = '';

  beforeAll(async () => {
    resetRecordEventModelCacheForTests();
    sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    holder.sequelize = sequelize;
    configureRecordEventSequelizeForTests(sequelize);
    configureAgentRunsSequelizeForTests(sequelize);
    configureStoredFileSequelizeForTests(sequelize);
    fileRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-routes-files-'));
    settingsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-routes-settings-'));
    configureFileStoreRootForTests(fileRoot);
    await ensureRecordEventTables(sequelize);
    for (const model of [
      getAiChatSessionModel(sequelize),
      getAiAgentRunModel(sequelize),
      getAgentStopModel(sequelize),
      getAiAgentTraceModel(sequelize),
      getAiAgentApplySnapshotModel(sequelize),
      getStoredFileModel(sequelize),
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await model.sync();
    }

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const userId = Number(req.header('x-test-user') ?? 0);
      const role = String(req.header('x-test-role') ?? 'STAFF');
      if (userId > 0) req.auth = { userId, email: `u${userId}@example.test`, role, roles: [role] };
      next();
    });
    const { mountAiRoutes } = await import('../ai.routes');
    mountAiRoutes(app, {
      settingsPath: path.join(settingsDir, 'settings.json'),
      aiChatRateLimiter: (_req, _res, next) => next(),
    });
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
    configureRecordEventSequelizeForTests(null);
    configureAgentRunsSequelizeForTests(null);
    configureStoredFileSequelizeForTests(null);
    configureFileStoreRootForTests(null);
    resetRecordEventModelCacheForTests();
    holder.sequelize = null;
    await sequelize.close();
    await fs.rm(fileRoot, { recursive: true, force: true });
    await fs.rm(settingsDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await getAiChatSessionModel(sequelize).destroy({ where: {} });
    await getAiAgentRunModel(sequelize).destroy({ where: {} });
  });

  const ALICE = 7;
  const BOB = 8;

  const call = (
    method: string,
    route: string,
    user: number,
    options: { role?: string; body?: unknown; form?: FormData } = {},
  ) => fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(user ? { 'x-test-user': String(user), 'x-test-role': options.role ?? 'STAFF' } : {}),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(options.form ? { body: options.form } : options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const createSession = async (userId: number, title: string): Promise<number> => {
    const row = await getAiChatSessionModel(sequelize).create({
      userId: String(userId),
      title,
      modelId: null,
      messagesJson: JSON.stringify([{ role: 'user', content: `hello from ${title}` }]),
      messageCount: 1,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      agentCapabilityScopeJson: null,
      contextHistorySummary: null,
      deletedAt: null,
    });
    return Number(row.get('id'));
  };

  const createRun = async (userId: number, runKey: string, status: string, resumeState: string | null = null) => {
    await getAiAgentRunModel(sequelize).create({
      runKey,
      userId: String(userId),
      chatSessionId: null,
      trigger: 'chat',
      status,
      resumeState,
      endedAt: status === 'waiting_approval' ? null : new Date(),
    });
  };

  it('needs a signed-in user', async () => {
    expect((await call('POST', '/api/ai/chat', 0, { body: {} })).status).toBe(401);
    expect((await call('GET', '/api/ai/chats', 0)).status).toBe(401);
    expect((await call('GET', '/api/ai/settings', 0)).status).toBe(401);
  });

  it('a regular user chats and reads the chat model list and their own assistant access', async () => {
    const chat = await call('POST', '/api/ai/chat', ALICE, { body: { messages: [{ role: 'user', content: 'hi' }] } });
    expect(chat.status).toBe(200);
    expect(await chat.json()).toMatchObject({ text: 'hello' });

    const stream = await call('POST', '/api/ai/chat/stream', ALICE, { body: { messages: [{ role: 'user', content: 'hi' }] } });
    expect(stream.status).toBe(200);
    expect(await stream.text()).toContain('"type":"done"');

    const models = await call('GET', '/api/ai/models/available', ALICE);
    expect(models.status).toBe(200);
    const modelsText = await models.text();
    expect(modelsText).not.toMatch(/apiKey"|baseUrl/i);
    expect(JSON.parse(modelsText)).toMatchObject({ success: true, agentDisplayName: expect.any(String) });

    const me = await call('GET', '/api/ai/mcp-access/me', ALICE);
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ userId: ALICE });
  });

  it('a regular user lists, creates, reads and renames their own chats; another user\'s chat answers 404', async () => {
    const created = await call('POST', '/api/ai/chats', ALICE, { body: { title: 'Mine', messages: [] } });
    expect(created.status).toBe(201);
    const mine = Number(((await created.json()) as { session: { id: number } }).session.id);
    const bobs = await createSession(BOB, 'Bob chat');

    const list = await call('GET', '/api/ai/chats', ALICE);
    expect(list.status).toBe(200);
    const items = ((await list.json()) as { items: Array<{ id: number; title: string }> }).items;
    expect(items.map((item) => item.title)).toEqual(['Mine']);

    expect((await call('GET', `/api/ai/chats/${mine}`, ALICE)).status).toBe(200);
    expect((await call('PUT', `/api/ai/chats/${mine}`, ALICE, { body: { title: 'Renamed' } })).status).toBe(200);

    expect((await call('GET', `/api/ai/chats/${bobs}`, ALICE)).status).toBe(404);
    expect((await call('PUT', `/api/ai/chats/${bobs}`, ALICE, { body: { title: 'Taken' } })).status).toBe(404);
    // Admins too: another user's chat is read on /admin/chat-sessions only.
    expect((await call('GET', `/api/ai/chats/${bobs}`, ALICE, { role: 'ADMIN' })).status).toBe(404);
    const row = await getAiChatSessionModel(sequelize).findOne({ where: { id: String(bobs) } });
    expect(row?.get('title')).toBe('Bob chat');
  });

  it('a regular user runs the agent in their own chat; another user\'s chat answers 404 and starts no run', async () => {
    const mine = await createSession(ALICE, 'Mine');
    const bobs = await createSession(BOB, 'Bob chat');

    const run = await call('POST', '/api/ai/agent/run', ALICE, { body: { sessionId: mine, messages: [{ role: 'user', content: 'hi' }] } });
    expect(run.status).toBe(200);
    expect(await run.text()).toContain('"type":"run_started"');

    const denied = await call('POST', '/api/ai/agent/run', ALICE, { body: { sessionId: bobs, messages: [{ role: 'user', content: 'hi' }] } });
    expect(denied.status).toBe(404);
    expect(await getAiAgentRunModel(sequelize).count({ where: { chatSessionId: String(bobs) } })).toBe(0);
  });

  it('only the run\'s owner follows and stops it; another user (an admin too) gets 404', async () => {
    const runKey = '11111111-1111-4111-8111-111111111111';
    await createRun(ALICE, runKey, 'completed');

    const own = await call('GET', `/api/ai/agent/runs/${runKey}/stream`, ALICE);
    expect(own.status).toBe(200);
    expect(await own.text()).toContain('run_ended');

    expect((await call('GET', `/api/ai/agent/runs/${runKey}/stream`, BOB)).status).toBe(404);
    expect((await call('GET', `/api/ai/agent/runs/${runKey}/stream`, BOB, { role: 'ADMIN' })).status).toBe(404);

    expect((await call('POST', '/api/ai/agent/stop', ALICE, { body: { runId: runKey } })).status).toBe(200);
    expect((await call('POST', '/api/ai/agent/stop', BOB, { body: { runId: runKey } })).status).toBe(404);
    expect((await call('POST', '/api/ai/agent/stop', BOB, { role: 'ADMIN', body: { runId: runKey } })).status).toBe(404);
  });

  it('only the run\'s owner decides its approval; another user gets 404', async () => {
    const runKey = '22222222-2222-4222-8222-222222222222';
    await createRun(ALICE, runKey, 'waiting_approval', JSON.stringify({ request: {}, pause: { approvals: [{ approvalId: 'ap-1' }] }, decisions: {} }));
    expect(await listWaitingAgentRuns(ALICE)).toHaveLength(1);

    expect((await call('POST', '/api/ai/agent/approval', BOB, { body: { approvalId: 'ap-1', decision: 'approved' } })).status).toBe(404);
    expect((await call('POST', '/api/ai/agent/approval', ALICE, { body: { approvalId: 'ap-1', decision: 'approved' } })).status).toBe(200);
  });

  it('a regular user uploads and reads their own chat file; another user gets 404', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello file'], { type: 'text/plain' }), 'note.txt');
    const upload = await call('POST', '/api/ai/files', ALICE, { form });
    expect(upload.status).toBe(201);
    const { attachment } = await upload.json() as { attachment: { fileId: string } };

    const own = await call('GET', `/api/ai/files/${attachment.fileId}`, ALICE);
    expect(own.status).toBe(200);
    expect(await own.text()).toBe('hello file');
    expect((await call('GET', `/api/ai/files/${attachment.fileId}`, BOB)).status).toBe(404);
  });

  it('a regular user gets 403 on developer and admin routes', async () => {
    for (const [method, route] of [
      ['POST', '/api/ai/agent/apply'],
      ['POST', '/api/ai/agent/rollback'],
      ['POST', '/api/ai/agent/plan-approval'],
      ['POST', '/api/ai/agent/proposal-feedback'],
      ['GET', '/api/ai/agent/latest-apply'],
      ['GET', '/api/ai/agent/traces/1'],
      ['POST', '/api/ai/sql-console/assist'],
      ['POST', '/api/ai/image/edit'],
      ['GET', '/api/ai/settings'],
      ['GET', '/api/ai/models'],
      ['GET', '/api/ai/mcp-servers'],
      ['GET', '/api/ai/mcp-access/roles/STAFF'],
      ['GET', '/api/ai/admin/chat-sessions'],
    ] as const) {
      // eslint-disable-next-line no-await-in-loop
      const response = await call(method, route, ALICE, method === 'POST' ? { body: {} } : {});
      expect(response.status, `${method} ${route}`).toBe(403);
    }
  });

  it('a developer gets the developer routes but not the admin ones; an admin gets both', async () => {
    // Past the guard: the handler answers (400 for a bad id), not 403.
    expect((await call('GET', '/api/ai/agent/traces/abc', BOB, { role: 'DEVELOPER' })).status).toBe(400);
    expect((await call('GET', '/api/ai/agent/latest-apply', BOB, { role: 'DEVELOPER' })).status).toBe(200);

    expect((await call('GET', '/api/ai/settings', BOB, { role: 'DEVELOPER' })).status).toBe(403);
    expect((await call('GET', '/api/ai/mcp-servers', BOB, { role: 'DEVELOPER' })).status).toBe(403);
    expect((await call('GET', '/api/ai/admin/chat-sessions', BOB, { role: 'DEVELOPER' })).status).toBe(403);

    expect((await call('GET', '/api/ai/agent/traces/abc', BOB, { role: 'ADMIN' })).status).toBe(400);
    expect((await call('GET', '/api/ai/settings', BOB, { role: 'ADMIN' })).status).not.toBe(403);
  });
});
