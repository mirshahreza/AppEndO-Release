import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../../../shared/api/contracts/feedback/constants';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';

const holder = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));
const pageAccess = vi.hoisted(() => ({ openPages: new Map<number, Set<string>>() }));
const notifications = vi.hoisted(() => ({ messages: [] as Array<Record<string, unknown>> }));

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

vi.mock('../feedbackPageAccess', () => ({
  userCanOpenPage: (pageKey: string, auth: { userId: number }) =>
    pageAccess.openPages.get(auth.userId)?.has(pageKey) ?? false,
  listAccessiblePageKeys: (auth: { userId: number }) =>
    [...(pageAccess.openPages.get(auth.userId) ?? [])],
}));

vi.mock('../../../domain/record-events/emitRecordEvent', () => ({
  emitRecordEvent: async () => undefined,
}));

vi.mock('../feedbackNotification.service', () => ({
  runFeedbackNotification: (task: () => Promise<void>) => {
    void task();
  },
  notifyNewFeedbackTicket: vi.fn(async () => undefined),
  notifyFeedbackMessagePosted: async (input: Record<string, unknown>) => {
    notifications.messages.push(input);
  },
  notifyFeedbackStatusChanged: vi.fn(async () => undefined),
  notifyFeedbackNeedsInfoTimeout: vi.fn(async () => undefined),
}));

vi.mock('../feedbackBaseInfo.service', () => ({
  assertFeedbackSubjectCode: vi.fn(async () => undefined),
  buildFeedbackLabelMap: async () => new Map<string, string>(),
  listFeedbackSubjectOptions: async () => [],
}));

vi.mock('../feedbackAttachment.service', () => ({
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
import { FeedbackService, FeedbackServiceError } from '../feedback.service';

const ADMIN = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
const SUBMITTER = { userId: 2, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const VIEWER = { userId: 3, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const OUTSIDER = { userId: 4, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;

const service = new FeedbackService('unused-settings.json');

const createTicket = async (overrides: Partial<Parameters<typeof feedbackRepository.createTicket>[0]> = {}) => {
  const ticket = await feedbackRepository.createTicket({
    type: '100.3.1',
    title: 'Broken button',
    submitterUserId: 2n,
    pageKey: 'users',
    route: '/studio/users',
    metadataJson: JSON.stringify({ userAgent: 'test-agent' }),
    anonymousContactJson: null,
    assigneeRoleName: 'PRODUCT_BACKLOG',
    messageCount: 1,
    lastMessageAt: new Date(),
    ...overrides,
  });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: 'It does nothing.', authorUserId: 2n });
  return ticket;
};

const expectServiceError = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(FeedbackServiceError);
  await promise.catch((error: FeedbackServiceError) => expect(error.code).toBe(code));
};

beforeAll(async () => {
  holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  await holder.sequelize.query(
    'CREATE TABLE base_users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL)',
  );
  await holder.sequelize.query(
    "INSERT INTO base_users (id, username) VALUES (1, 'alice'), (2, 'bob'), (3, 'carol'), (4, 'dave')",
  );
  await holder.sequelize.query(
    `CREATE TABLE base_user_profiles (user_id INTEGER PRIMARY KEY, firstname TEXT, lastname TEXT,
       company_name TEXT, person_type_code TEXT)`,
  );
  await holder.sequelize.query(
    "INSERT INTO base_user_profiles (user_id, firstname, lastname) VALUES (2, 'Bob', 'Builder')",
  );
  await ensureFeedbackTables(holder.sequelize);
});

afterAll(async () => {
  await holder.sequelize.close();
});

beforeEach(async () => {
  for (const table of [
    'base_app_feedback_votes',
    'base_app_feedback_read_cursors',
    'base_app_feedback_attachments',
    'base_app_feedback_messages',
    'base_app_feedback',
  ]) {
    await holder.sequelize.query(`DELETE FROM ${table}`);
  }
  notifications.messages.length = 0;
  pageAccess.openPages = new Map([
    [2, new Set(['users'])],
    [3, new Set(['users'])],
    [4, new Set(['roles'])],
  ]);
});

describe('page comments (#439)', () => {
  it('lists every comment of the page, modals included, only for users who can open it', async () => {
    await createTicket();
    await createTicket({ title: 'Modal glitch', surfaceKind: 'modal', surfaceKey: 'user-editor' });
    await createTicket({ title: 'Elsewhere', pageKey: 'roles', submitterUserId: 4n });

    const page = await service.listPageComments(VIEWER, { pageKey: 'users' });
    expect(page.items.map((item) => item.title).sort()).toEqual(['Broken button', 'Modal glitch']);

    const modal = await service.listPageComments(VIEWER, { pageKey: 'users', surfaceKey: 'user-editor' });
    expect(modal.items.map((item) => item.title)).toEqual(['Modal glitch']);

    await expectServiceError(service.listPageComments(OUTSIDER, { pageKey: 'users' }), 'FEEDBACK_FORBIDDEN');
    expect((await service.listPageComments(ADMIN, { pageKey: 'users' })).total).toBe(2);
  });

  it('lists every page comment the viewer may see when pageKey is omitted', async () => {
    await createTicket();
    await createTicket({ title: 'On roles', pageKey: 'roles', submitterUserId: 4n });
    await createTicket({ title: 'Private', pageKey: 'settings', submitterUserId: 4n });

    const hub = await service.listPageComments(VIEWER, {});
    expect(hub.total).toBe(1);
    expect(hub.items[0]?.title).toBe('Broken button');

    const outsiderOwn = await service.listPageComments(OUTSIDER, {});
    expect(outsiderOwn.items.map((item) => item.title).sort()).toEqual(['On roles', 'Private']);

    const adminHub = await service.listPageComments(ADMIN, {});
    expect(adminHub.total).toBe(3);
  });

  it('shows display names and hides internal notes, files, contact and metadata from page viewers', async () => {
    const ticket = await createTicket();
    await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'STAFF', body: 'Looking into it.', authorUserId: 1n });
    const internal = await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'INTERNAL', body: 'Secret', authorUserId: 1n });
    const file = await feedbackRepository.createAttachment({
      fileName: 'shot.png', mimeType: 'image/png', sizeBytes: 1, storageKey: 'k', uploadedByUserId: 1n, stagedSessionKey: null,
    });
    await feedbackRepository.linkAttachments([file.id], ticket.id, internal.id);

    const [listed] = (await service.listPageComments(VIEWER, { pageKey: 'users' })).items;
    expect(listed.submitterDisplayName).toBe('Bob Builder');
    expect(listed.metadata).toBeNull();
    expect(listed.assigneeRoleName).toBeNull();

    const seen = await service.getPageComment(Number(ticket.id), VIEWER);
    expect(seen.messages.map((message) => message.kind)).toEqual(['SUBMITTER', 'STAFF']);
    expect(seen.messages[0].authorDisplayName).toBe('Bob Builder');
    expect(seen.messages[1].authorDisplayName).toBe('alice');
    expect(seen.messages.every((message) => message.attachments.length === 0)).toBe(true);

    const staff = await service.getPageComment(Number(ticket.id), ADMIN);
    expect(staff.messages.map((message) => message.kind)).toEqual(['SUBMITTER', 'STAFF', 'INTERNAL']);
    expect(staff.messages[2].attachments).toHaveLength(1);
    expect(staff.metadata).not.toBeNull();

    await expectServiceError(service.getPageComment(Number(ticket.id), OUTSIDER), 'FEEDBACK_FORBIDDEN');
  });

  it('lets other viewers +1 and take it back, but not on their own or a closed comment', async () => {
    const ticket = await createTicket();
    const voted = await service.setPageVote(Number(ticket.id), true, VIEWER);
    expect(voted.voteCount).toBe(1);
    expect(voted.viewerHasVoted).toBe(true);
    expect((await service.setPageVote(Number(ticket.id), true, VIEWER)).voteCount).toBe(1);
    expect((await feedbackRepository.listVoterIds(ticket.id)).map(Number)).toEqual([3]);

    const [listed] = (await service.listPageComments(VIEWER, { pageKey: 'users' })).items;
    expect(listed.viewerHasVoted).toBe(true);

    const unvoted = await service.setPageVote(Number(ticket.id), false, VIEWER);
    expect(unvoted.voteCount).toBe(0);
    expect(unvoted.viewerHasVoted).toBe(false);

    await expectServiceError(service.setPageVote(Number(ticket.id), true, SUBMITTER), 'FEEDBACK_FORBIDDEN');
    const closed = await createTicket({ status: 'REJECTED' });
    await expectServiceError(service.setPageVote(Number(closed.id), true, VIEWER), 'FEEDBACK_CLOSED');
  });

  it('posts a COMMENT for other viewers and a SUBMITTER reply for the author', async () => {
    const ticket = await createTicket({ status: 'NEEDS_INFO' });

    const commented = await service.postPageReply(Number(ticket.id), { body: 'Same here on Firefox.' }, VIEWER, 's');
    const comment = commented.messages.at(-1)!;
    expect(comment.kind).toBe('COMMENT');
    expect(comment.authorDisplayName).toBe('carol');
    expect(commented.status).toBe('NEEDS_INFO');
    expect(notifications.messages.at(-1)).toMatchObject({ kind: 'COMMENT', submitterUserId: 2, authorUserId: 3 });

    const replied = await service.postPageReply(Number(ticket.id), { body: 'Chrome 120.' }, SUBMITTER, 's');
    expect(replied.messages.at(-1)!.kind).toBe('SUBMITTER');
    expect(replied.status).toBe('UNDER_REVIEW');

    await expectServiceError(service.postPageReply(Number(ticket.id), { body: ' ' }, VIEWER, 's'), 'FEEDBACK_VALIDATION');
    await expectServiceError(service.postPageReply(Number(ticket.id), { body: 'Hi' }, OUTSIDER, 's'), 'FEEDBACK_FORBIDDEN');
  });

  it('keeps COMMENT out of the Inbox message endpoint', async () => {
    const ticket = await createTicket();
    await expectServiceError(
      service.postMessage(Number(ticket.id), { body: 'x', kind: 'COMMENT' as 'STAFF' }, ADMIN, 's'),
      'FEEDBACK_VALIDATION',
    );
  });
});
