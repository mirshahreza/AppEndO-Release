import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../../../shared/api/contracts/feedback/constants';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';

const holder = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));
const recordEvents = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const notifications = vi.hoisted(() => ({
  statusChanged: [] as Array<Record<string, unknown>>,
  timeouts: [] as Array<Record<string, unknown>>,
}));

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

vi.mock('../../../domain/record-events/emitRecordEvent', () => ({
  emitRecordEvent: async (input: Record<string, unknown>) => {
    recordEvents.push(input);
  },
}));

vi.mock('../feedbackNotification.service', () => ({
  runFeedbackNotification: (task: () => Promise<void>) => {
    void task();
  },
  notifyNewFeedbackTicket: vi.fn(async () => undefined),
  notifyFeedbackMessagePosted: vi.fn(async () => undefined),
  notifyFeedbackStatusChanged: async (input: Record<string, unknown>) => {
    notifications.statusChanged.push(input);
  },
  notifyFeedbackNeedsInfoTimeout: async (input: Record<string, unknown>) => {
    notifications.timeouts.push(input);
  },
}));

vi.mock('../feedbackBaseInfo.service', () => ({
  assertFeedbackSubjectCode: vi.fn(async () => undefined),
  buildFeedbackLabelMap: async () => new Map<string, string>(),
  listFeedbackSubjectOptions: async () => [],
}));

vi.mock('../feedbackAttachment.service', () => ({
  FeedbackAttachmentError: class extends Error {},
  linkAttachmentsToMessage: vi.fn(async () => undefined),
  mapAttachmentRows: () => [],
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
import { runFeedbackNeedsInfoSweep } from '../feedbackNeedsInfoSweep';

const ADMIN = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
const SUBMITTER = { userId: 2, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const VOTER = { userId: 3, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;

const service = new FeedbackService('unused-settings.json');

const createTicket = async (overrides: Partial<Parameters<typeof feedbackRepository.createTicket>[0]> = {}) => (
  feedbackRepository.createTicket({
    type: '100.3.1',
    title: 'Broken button',
    submitterUserId: 2n,
    route: '/studio/users',
    messageCount: 1,
    lastMessageAt: new Date(),
    ...overrides,
  })
);

const statusOf = async (id: bigint) => (await feedbackRepository.findTicketById(id))?.status;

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
  recordEvents.length = 0;
  notifications.statusChanged.length = 0;
  notifications.timeouts.length = 0;
});

describe('feedback status lifecycle (#438)', () => {
  it('asks the submitter (NEEDS_INFO) with a STAFF question, and their reply hands it back', async () => {
    const ticket = await createTicket();

    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'NEEDS_INFO' }, ADMIN),
      'FEEDBACK_REASON_REQUIRED',
    );

    const asked = await service.updateStatus(
      Number(ticket.id),
      { status: 'NEEDS_INFO', note: 'Which browser?' },
      ADMIN,
    );
    expect(asked.status).toBe('NEEDS_INFO');
    expect(asked.needsInfoSince).not.toBeNull();
    expect(asked.messages.at(-1)).toMatchObject({ kind: 'STAFF', body: 'Which browser?' });
    expect(recordEvents.at(-1)).toMatchObject({
      subjectKind: 'base_app_feedback',
      eventKind: 'status.changed',
      fromValue: { value: 'NEW' },
      toValue: { value: 'NEEDS_INFO' },
      reasonText: 'Which browser?',
    });
    expect(notifications.statusChanged.at(-1)).toMatchObject({ to: 'NEEDS_INFO', submitterUserId: 2 });

    const replied = await service.postMessage(Number(ticket.id), { body: 'Firefox' }, SUBMITTER, 'session');
    expect(replied.status).toBe('UNDER_REVIEW');
    expect(replied.needsInfoSince).toBeNull();
    expect(recordEvents.at(-1)).toMatchObject({
      fromValue: { value: 'NEEDS_INFO' },
      toValue: { value: 'UNDER_REVIEW' },
      payload: { trigger: 'submitter-reply' },
    });
  });

  it('refuses moves outside the lifecycle and moves the viewer may not make', async () => {
    const ticket = await createTicket();
    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'SHIPPED' }, ADMIN),
      'FEEDBACK_TRANSITION_INVALID',
    );
    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'APPROVED' }, SUBMITTER),
      'FEEDBACK_FORBIDDEN',
    );
    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'TRIAGED' as never }, ADMIN),
      'FEEDBACK_VALIDATION',
    );
    expect(await statusOf(ticket.id)).toBe('NEW');
  });

  it('a staff reply starts the review', async () => {
    const ticket = await createTicket();
    const detail = await service.postMessage(Number(ticket.id), { body: 'Looking at it', kind: 'STAFF' }, ADMIN, 's');
    expect(detail.status).toBe('UNDER_REVIEW');
  });

  it('merges a duplicate: its voters and submitter vote on the original', async () => {
    const original = await createTicket({ title: 'Original', submitterUserId: 4n });
    const duplicate = await createTicket({ title: 'Duplicate', submitterUserId: 2n });
    await feedbackRepository.addVote(duplicate.id, 3n);
    await feedbackRepository.addVote(duplicate.id, 4n); // the original's submitter: not moved

    await expectServiceError(
      service.updateStatus(Number(duplicate.id), { status: 'DUPLICATE', note: 'Same bug' }, ADMIN),
      'FEEDBACK_VALIDATION',
    );
    const merged = await service.updateStatus(
      Number(duplicate.id),
      { status: 'DUPLICATE', note: 'Same bug', duplicateOfId: String(original.id) },
      ADMIN,
    );
    expect(merged.status).toBe('DUPLICATE');
    expect(merged.duplicateOfId).toBe(String(original.id));
    expect(merged.voteCount).toBe(0);
    expect((await feedbackRepository.listVoterIds(original.id)).sort()).toEqual([2n, 3n]);
    expect(recordEvents.at(-1)).toMatchObject({
      toValue: { value: 'DUPLICATE' },
      payload: { duplicateOfId: String(original.id), movedVoterCount: 2 },
    });
  });

  it('SHIPPED notifies the submitter and every voter; the submitter then accepts or asks for rework', async () => {
    const ticket = await createTicket();
    await feedbackRepository.addVote(ticket.id, 3n);
    await service.updateStatus(Number(ticket.id), { status: 'APPROVED' }, ADMIN);
    await service.updateStatus(Number(ticket.id), { status: 'SHIPPED' }, ADMIN);
    expect(notifications.statusChanged.at(-1)).toMatchObject({
      to: 'SHIPPED',
      submitterUserId: 2,
      voterUserIds: [3],
      pageRoute: '/studio/users',
    });

    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'ACCEPTED' }, VOTER),
      'FEEDBACK_FORBIDDEN',
    );
    await expectServiceError(
      service.updateStatus(Number(ticket.id), { status: 'REWORK' }, SUBMITTER),
      'FEEDBACK_REASON_REQUIRED',
    );
    const rework = await service.updateStatus(
      Number(ticket.id),
      { status: 'REWORK', note: 'Still broken on mobile' },
      SUBMITTER,
    );
    expect(rework.status).toBe('REWORK');
    expect(rework.messages.at(-1)).toMatchObject({ kind: 'SUBMITTER', body: 'Still broken on mobile' });

    await service.updateStatus(Number(ticket.id), { status: 'SHIPPED' }, ADMIN);
    const accepted = await service.updateStatus(Number(ticket.id), { status: 'ACCEPTED' }, SUBMITTER);
    expect(accepted.status).toBe('ACCEPTED');
    await expectServiceError(
      service.postMessage(Number(ticket.id), { body: 'one more thing' }, SUBMITTER, 's'),
      'FEEDBACK_CLOSED',
    );
  });

  it('DEFERRED keeps a review date and leaving it clears the date', async () => {
    const ticket = await createTicket();
    const deferred = await service.updateStatus(
      Number(ticket.id),
      { status: 'DEFERRED', note: 'Next quarter', deferredUntil: '2027-03-01' },
      ADMIN,
    );
    expect(deferred.deferredUntil?.slice(0, 10)).toBe('2027-03-01');
    const back = await service.updateStatus(Number(ticket.id), { status: 'APPROVED' }, ADMIN);
    expect(back.deferredUntil).toBeNull();
  });
});

describe('NEEDS_INFO sweep', () => {
  const policy = { enabled: true, needsInfoReminderDays: 7, needsInfoCloseDays: 14 };
  const day = 24 * 60 * 60 * 1000;

  it('reminds once after N days, then closes after M days', async () => {
    const ticket = await createTicket({ status: 'NEEDS_INFO' });
    const enteredAt = new Date('2026-12-01T00:00:00Z');
    await feedbackRepository.updateTicket(ticket.id, { needsInfoAt: enteredAt });

    expect(await runFeedbackNeedsInfoSweep(policy, new Date(enteredAt.getTime() + 3 * day)))
      .toEqual({ reminded: 0, closed: 0 });
    expect(await runFeedbackNeedsInfoSweep(policy, new Date(enteredAt.getTime() + 8 * day)))
      .toEqual({ reminded: 1, closed: 0 });
    expect(await runFeedbackNeedsInfoSweep(policy, new Date(enteredAt.getTime() + 9 * day)))
      .toEqual({ reminded: 0, closed: 0 });
    expect(notifications.timeouts).toEqual([
      expect.objectContaining({ kind: 'reminder', submitterUserId: 2, closeInDays: 7 }),
    ]);

    expect(await runFeedbackNeedsInfoSweep(policy, new Date(enteredAt.getTime() + 15 * day)))
      .toEqual({ reminded: 0, closed: 1 });
    expect(await statusOf(ticket.id)).toBe('CLOSED');
    expect(recordEvents.at(-1)).toMatchObject({
      fromValue: { value: 'NEEDS_INFO' },
      toValue: { value: 'CLOSED' },
      actorKind: 'system',
      payload: { trigger: 'needs-info-timeout' },
    });
    expect(notifications.timeouts.at(-1)).toMatchObject({ kind: 'closed' });
  });

  it('does nothing when feedback is off or the steps are 0', async () => {
    const ticket = await createTicket({ status: 'NEEDS_INFO' });
    await feedbackRepository.updateTicket(ticket.id, { needsInfoAt: new Date('2026-01-01T00:00:00Z') });
    const now = new Date('2026-12-01T00:00:00Z');
    expect(await runFeedbackNeedsInfoSweep({ ...policy, enabled: false }, now)).toEqual({ reminded: 0, closed: 0 });
    expect(await runFeedbackNeedsInfoSweep({ enabled: true, needsInfoReminderDays: 0, needsInfoCloseDays: 0 }, now))
      .toEqual({ reminded: 0, closed: 0 });
    expect(await statusOf(ticket.id)).toBe('NEEDS_INFO');
  });
});
