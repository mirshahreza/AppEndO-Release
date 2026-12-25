import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../domain/workflow/engine/workItemInboxService', () => ({
  listActiveWorkItemInbox: async () => ({ assigned: [], claimed: [], claimable: [] }),
}));
vi.mock('../../notifications/userNotification.service', () => ({ listUserNotifications: async () => [] }));
vi.mock('../personalInboxDirectMessageItems', () => ({ collectPersonalInboxDirectMessageItems: async () => [] }));
vi.mock('../../../domain/personal-inbox/personalInboxSeen.repository', () => ({
  personalInboxSeenRepository: { listSeenItemKeys: async () => new Set<string>() },
}));
const logError = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/logging/Logger', async (original) => ({
  ...(await original<object>()),
  logger: { error: logError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { FeedbackServiceError, type FeedbackService } from '../../feedback/feedback.service';
import { collectPersonalInboxItemsUnfiltered } from '../personalInboxLiveCollector';

const auth = { userId: 7, roles: ['SUPPORT'] } as never;
const ticket = (id: string) => ({
  id, title: `Ticket ${id}`, status: 'NEW', priority: 'NORMAL', unreadCount: 0, messageCount: 1,
  submittedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', lastMessageAt: null,
  submitterUserId: 1, assigneeUserId: 7, metadata: null,
});
const collect = (listAdmin: unknown) => collectPersonalInboxItemsUnfiltered(auth, {
  listMine: async () => ({ items: [] }),
  listAdmin,
} as unknown as FeedbackService);

describe('personal inbox feedback buckets (#326)', () => {
  beforeEach(() => logError.mockClear());

  it('brings in the tickets assigned to the user and to their role', async () => {
    const listAdmin = vi.fn(async (_auth: unknown, query: { bucket: string; limit: number }) => ({
      items: [ticket(query.bucket === 'ASSIGNED_TO_ME' ? '11' : '12')],
      total: 1,
    }));
    const items = await collect(listAdmin);
    expect(listAdmin.mock.calls.map((call) => call[1])).toEqual([
      { bucket: 'ASSIGNED_TO_ME', limit: 40 },
      { bucket: 'MY_ROLE_QUEUE', limit: 40 },
    ]);
    expect(items).toHaveLength(2);
  });

  it('skips a forbidden bucket quietly, and reports any other failure', async () => {
    expect(await collect(async () => { throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'no'); })).toEqual([]);
    expect(logError).not.toHaveBeenCalled();
    expect(await collect(async () => { throw new Error('db down'); })).toEqual([]);
    expect(logError).toHaveBeenCalledTimes(2);
  });
});
