import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ sendEmail: vi.fn(), markSent: vi.fn(), markLedger: vi.fn() }));
vi.mock('../../email/email.service', () => ({
  sendEmail: mocks.sendEmail,
  buildAppLink: (path: string) => `https://app.test${path}`,
}));
vi.mock('../../../domain/users/userRepository', () => ({ findUserIdEmail: async () => ({ id: 7, email: 'user@example.test' }) }));
vi.mock('../../../domain/users/userNotificationDigestRepository', () => ({
  listUsersWithPendingDigestItems: async () => [{ userId: 7, oldestPendingCreatedAt: new Date(0) }],
  listPendingDigestItemsForUser: async () => [
    { id: 1, title: 'One', body: 'Body', href: '/notes/1', metadataJson: null },
    { id: 2, title: 'Two', body: '', href: null, metadataJson: null },
  ],
  markNotificationDigestItemsSent: mocks.markSent,
}));
vi.mock('../userMessageDispatch.service', () => ({ markUserMessageDispatchesSentForDigestItems: mocks.markLedger }));

import { scanAndSendDueNotificationDigests } from '../notificationDigestScanner';

describe('scanAndSendDueNotificationDigests', () => {
  beforeEach(() => mocks.sendEmail.mockResolvedValue({ delivered: true, mode: 'smtp' }));
  afterEach(() => vi.clearAllMocks());

  it('sends one email with the full address of each notification', async () => {
    expect(await scanAndSendDueNotificationDigests()).toMatchObject({ usersSent: 1, itemsSent: 2, sendErrors: 0 });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ text: '- One: Body\nhttps://app.test/notes/1\n- Two' }));
    expect(mocks.markSent).toHaveBeenCalledWith([1, 2]);
  });

  it('keeps the items for the next scan when the email was only logged', async () => {
    mocks.sendEmail.mockResolvedValue({ delivered: false, mode: 'log' });
    expect(await scanAndSendDueNotificationDigests()).toMatchObject({ usersSent: 0, sendErrors: 1 });
    expect(mocks.markSent).not.toHaveBeenCalled();
  });
});
