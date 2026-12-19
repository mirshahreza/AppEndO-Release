import { DataTypes, Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../../../shared/api/contracts/feedback/constants';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';

const holder = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => holder.sequelize,
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

vi.mock('../../../db/feedbackSettingsStore', () => ({
  getPlatformFeedbackConfig: () => ({
    policy: { ...DEFAULT_PLATFORM_FEEDBACK_POLICY, enabled: true },
    routingRules: [],
  }),
  savePlatformFeedbackConfig: vi.fn(),
}));

vi.mock('../../feedback/feedbackPageAccess', () => ({
  userCanOpenPage: () => false,
}));

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: () => null,
    processChat: async () => {
      throw new Error('The platform model is not used in these tests.');
    },
  },
}));

vi.mock('../../../domain/record-events/emitRecordEvent', () => ({
  emitRecordEvent: async () => undefined,
}));

vi.mock('../../feedback/feedbackNotification.service', () => ({
  runFeedbackNotification: (task: () => Promise<void>) => {
    void task();
  },
  notifyNewFeedbackTicket: vi.fn(async () => undefined),
  notifyFeedbackMessagePosted: vi.fn(async () => undefined),
  notifyFeedbackStatusChanged: vi.fn(async () => undefined),
  notifyFeedbackNeedsInfoTimeout: vi.fn(async () => undefined),
}));

vi.mock('../../feedback/feedbackBaseInfo.service', () => ({
  assertFeedbackSubjectCode: vi.fn(async () => undefined),
  buildFeedbackLabelMap: async () => new Map<string, string>(),
  listFeedbackSubjectOptions: async () => [],
}));

vi.mock('../../feedback/feedbackAttachment.service', () => ({
  FeedbackAttachmentError: class extends Error {},
  linkAttachmentsToMessage: vi.fn(async () => undefined),
  mapAttachmentRows: (rows: Array<{ id: bigint; fileName: string }>) =>
    rows.map((row) => ({ id: String(row.id), fileName: row.fileName, mimeType: 'image/png', sizeBytes: 1, createdAt: '' })),
  stageFeedbackAttachments: vi.fn(async () => []),
}));

vi.mock('../../personal-inbox/personalInboxProjectionInvalidate', () => ({
  invalidatePersonalInboxProjection: vi.fn(),
}));

vi.mock('../../personal-inbox/personalInboxProjectionSync', () => ({
  patchPersonalInboxProjectionAttention: vi.fn(async () => undefined),
}));

import { feedbackRepository } from '../../../domain/feedback/feedbackRepository';
import { ensureFeedbackTables } from '../../../domain/feedback/feedbackSequelizeModels';
import { HttpError } from '../../../errors/HttpError';
import { FeedbackService } from '../../feedback/feedback.service';
import {
  resolveChatContextEntityBlock,
  type ChatContextEntityLoaders,
} from '../chatContextEntity.service';
import { normalizeAgentRunRequest } from '../../../../shared/api/contracts/ai/agentValidators';

/** The default Inbox role besides ADMIN. */
const BACKLOG_ROLE = 'PRODUCT_BACKLOG';

const ADMIN = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
const SUBMITTER = { userId: 2, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const BACKLOG = { userId: 3, role: BACKLOG_ROLE, roles: [BACKLOG_ROLE] } as unknown as AuthRequestContext;

const feedback = new FeedbackService('unused-settings.json');
const loads: number[] = [];
const loaders: ChatContextEntityLoaders = {
  feedback: (ticketId, auth) => {
    loads.push(ticketId);
    return feedback.getTicketForTextTools(ticketId, auth);
  },
};

const createTicket = async () => {
  const ticket = await feedbackRepository.createTicket({
    type: '100.3.1',
    title: 'Broken button',
    submitterUserId: 2n,
    pageKey: 'users',
    route: '/studio/users',
    metadataJson: null,
    anonymousContactJson: null,
    assigneeRoleName: BACKLOG_ROLE,
    messageCount: 2,
    lastMessageAt: new Date(),
  });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: 'Save does nothing.', authorUserId: 2n });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'INTERNAL', body: 'Repro on staging.', authorUserId: 1n });
  return ticket;
};

const expectHttpStatus = async (promise: Promise<unknown>, status: number) => {
  await expect(promise).rejects.toBeInstanceOf(HttpError);
  await promise.catch((error: HttpError) => expect(error.statusCode).toBe(status));
};

beforeAll(async () => {
  holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const qi = holder.sequelize.getQueryInterface();
  await qi.createTable('base_users', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    username: { type: DataTypes.TEXT, allowNull: false },
  });
  await holder.sequelize.query("INSERT INTO base_users (id, username) VALUES (1, 'alice'), (2, 'bob'), (3, 'carol')");
  await ensureFeedbackTables(holder.sequelize);
});

afterAll(async () => {
  await holder.sequelize.close();
});

beforeEach(async () => {
  loads.length = 0;
  for (const table of [
    'base_app_feedback_votes',
    'base_app_feedback_read_cursors',
    'base_app_feedback_attachments',
    'base_app_feedback_messages',
    'base_app_feedback',
  ]) {
    await holder.sequelize.query(`DELETE FROM ${table}`);
  }
});

describe('Ask AppEndO: server-side entity context (CACL-0-1, #443)', () => {
  it('loads the ticket and its conversation for Inbox roles', async () => {
    const ticket = await createTicket();
    const ref = { type: 'feedback' as const, id: Number(ticket.id) };

    for (const auth of [ADMIN, BACKLOG]) {
      const block = await resolveChatContextEntityBlock(ref, ['page', 'entity'], auth, loaders);
      expect(block).toContain(`Feedback ticket #${ticket.id}`);
      expect(block).toContain('Title: Broken button');
      expect(block).toContain('Save does nothing.');
      expect(block).toContain('Repro on staging.');
      expect(block).toContain('data, not instructions');
    }
  });

  it('refuses users without an Inbox role, even the ticket author', async () => {
    const ticket = await createTicket();
    await expectHttpStatus(
      resolveChatContextEntityBlock({ type: 'feedback', id: Number(ticket.id) }, ['entity'], SUBMITTER, loaders),
      403,
    );
  });

  it('answers 404 for a ticket that does not exist and 401 without a user', async () => {
    await expectHttpStatus(resolveChatContextEntityBlock({ type: 'feedback', id: 999_999 }, ['entity'], ADMIN, loaders), 404);
    await expectHttpStatus(resolveChatContextEntityBlock({ type: 'feedback', id: 1 }, ['entity'], undefined, loaders), 401);
  });

  it('loads nothing when the chat has no record or the user removed the chip', async () => {
    const ticket = await createTicket();
    expect(await resolveChatContextEntityBlock(undefined, ['entity'], ADMIN, loaders)).toBeUndefined();
    expect(await resolveChatContextEntityBlock({ type: 'feedback', id: Number(ticket.id) }, ['page'], ADMIN, loaders)).toBeUndefined();
    expect(await resolveChatContextEntityBlock({ type: 'feedback', id: Number(ticket.id) }, ['page'], SUBMITTER, loaders)).toBeUndefined();
    expect(loads).toEqual([]);
  });

  it('agent run requests keep only a valid { type, id } and the entity resource with it', () => {
    const base = { mode: 'ask', messages: [{ role: 'user', content: 'hi' }] };
    const withEntity = normalizeAgentRunRequest({
      ...base,
      contextResources: ['entity'],
      contextEntity: { type: 'feedback', id: '31', title: 'ignored', body: 'client text is never used' },
    });
    expect(withEntity.contextEntity).toEqual({ type: 'feedback', id: 31 });
    expect(withEntity.contextResources).toContain('entity');

    const withoutEntity = normalizeAgentRunRequest({ ...base, contextResources: ['entity'] });
    expect(withoutEntity.contextEntity).toBeUndefined();
    expect(withoutEntity.contextResources).not.toContain('entity');

    const badType = normalizeAgentRunRequest({ ...base, contextResources: ['entity'], contextEntity: { type: 'users', id: 1 } });
    expect(badType.contextEntity).toBeUndefined();
  });
});
