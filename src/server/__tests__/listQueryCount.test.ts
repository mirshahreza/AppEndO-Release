import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../db/controlPlaneSequelize', async (original) => ({
  ...(await original<object>()),
  getControlPlaneSequelize: () => db.current,
}));

import { ensureControlPlaneOwnedTables } from '../db/controlPlaneOwnedTables';
import { createControlPlaneSequelize } from '../db/controlPlaneSequelize';
import { getAiChatSessionModel } from '../domain/ai/aiControlPlaneSequelizeModels';
import { ensureFeedbackTables, getFeedbackModels } from '../domain/feedback/feedbackSequelizeModels';
import { getUserModel } from '../domain/users/userSequelizeModels';
import type { AuthRequestContext } from '../middleware/auth.middleware';
import { AiChatHistoryService } from '../services/ai/chatHistory.service';
import { FeedbackService } from '../services/feedback/feedback.service';

/** A list must send the same number of statements for a few rows and for many (issue #326). */
describe('list statement counts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-list-count-'));
  const feedbackService = new FeedbackService('unused-settings.json');
  const admin = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
  let sequelize: Sequelize;
  let statements = 0;

  beforeAll(async () => {
    sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}` });
    db.current = sequelize;
    await ensureControlPlaneOwnedTables(sequelize);
    await ensureFeedbackTables(sequelize);
    await getUserModel().bulkCreate(Array.from({ length: 40 }, (_, index) => ({ id: String(index + 1), username: `u${index}`, email: `u${index}@example.com`, passwordHash: '-' })) as never);
    (sequelize as unknown as { options: { logging: unknown } }).options.logging = () => { statements += 1; };
  }, 120_000);
  afterAll(async () => {
    await sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const count = async (run: () => Promise<{ length: number }>, rows: number) => {
    // The first call may fill a cache.
    await run();
    statements = 0;
    expect((await run()).length).toBe(rows);
    expect(statements).toBeGreaterThan(0);
    return statements;
  };

  it('feedback, with a different user and an unread message on each ticket', async () => {
    const { ticket, message } = getFeedbackModels();
    const add = async (from: number, to: number) => {
      const numbers = Array.from({ length: to - from }, (_, offset) => from + offset);
      await ticket.bulkCreate(numbers.map((n) => ({ id: String(n + 1), type: 'BUG', status: 'NEW', title: `T${n}`, submitterUserId: '1', assigneeUserId: String((n % 40) + 1), messageCount: 1, lastMessageAt: new Date() })) as never);
      await message.bulkCreate(numbers.map((n) => ({ feedbackId: String(n + 1), authorUserId: String((n % 40) + 1), kind: 'STAFF', body: 'x' })) as never);
    };
    const mine = async () => (await feedbackService.listMine(admin, { page: 1, pageSize: 50 })).items;
    const inbox = async () => (await feedbackService.listAdmin(admin, { bucket: 'ALL', limit: 200 })).items;
    await add(0, 5);
    const few = [await count(mine, 5), await count(inbox, 5)];
    await add(5, 200);
    expect([await count(mine, 50), await count(inbox, 200)]).toEqual(few);
  });

  it('chat history', async () => {
    const list = async () => (await new AiChatHistoryService().listSessions({ userId: 1, role: 'ADMIN' } as never)).body.items;
    const add = (rows: number) => getAiChatSessionModel().bulkCreate(Array.from({ length: rows }, (_, n) => ({ userId: '1', title: `C${n}`, modelId: 'm', messagesJson: '[]' })) as never);
    await add(2);
    const few = await count(list, 2);
    await add(28);
    expect(await count(list, 30)).toBe(few);
  });
});
