import { afterEach, describe, expect, it, vi } from 'vitest';

const models = vi.hoisted(() => ({
  notification: {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    destroy: vi.fn(),
  },
  user: { findAll: vi.fn() },
}));

vi.mock('../../../domain/users/userSequelizeModels', () => ({
  getUserNotificationModel: () => models.notification,
  getUserModel: () => models.user,
}));

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => ({ getDialect: () => 'mssql' }),
}));

vi.mock('../../../config/settingsFile', () => ({
  SETTINGS_PATH: '/tmp/settings.json',
  buildDefaultRuntimeSettings: () => ({
    accessTokenSecret: 'test-access',
    refreshTokenSecret: 'test-refresh',
  }),
}));

vi.mock('../../../domain/users/userRoleRepository', () => ({
  listRoleMemberSummaries: vi.fn(),
}));

const invalidateMock = vi.fn();
const removeProjectionItemMock = vi.fn();
vi.mock('../../personal-inbox/personalInboxProjectionInvalidate', () => ({
  invalidatePersonalInboxProjection: (userId: number) => invalidateMock(userId),
}));
vi.mock('../../personal-inbox/personalInboxProjectionSync', () => ({
  patchPersonalInboxProjectionAttention: vi.fn(),
  removePersonalInboxProjectionItem: (...args: unknown[]) => removeProjectionItemMock(...args),
}));

import {
  createUserNotification,
  listUserNotifications,
  countUnreadNotifications,
  countUnseenNotifications,
  markNotificationsBellSeen,
  markNotificationRead,
  markAllNotificationsRead,
  listAllUserNotifications,
  deleteUserNotification,
} from '../userNotification.service';

describe('userNotification.service (HWF-0.1)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('createUserNotification writes a row with defaults', async () => {
    models.notification.create.mockResolvedValue({ get: () => '42' });
    const result = await createUserNotification({ userId: 7, title: 'Hi', body: 'Body' });
    expect(result).toEqual({ id: 42 });
    expect(models.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: '7', title: 'Hi', body: 'Body', severity: 'info', source: 'workflow' }),
    );
    expect(invalidateMock).toHaveBeenCalledWith(7);
  });

  it('listUserNotifications maps rows and scopes to userId', async () => {
    const createdAt = new Date('2026-08-30T00:00:00.000Z');
    models.notification.findAll.mockResolvedValue([
      { id: '1', title: 'T', body: 'B', severity: 'info', href: null, source: 'workflow', metadataJson: null, readAt: null, seenAt: null, createdAt },
    ]);
    const items = await listUserNotifications(7, { take: 10 });
    expect(items).toEqual([{ id: 1, title: 'T', body: 'B', severity: 'info', href: null, source: 'workflow', metadataJson: null, readAt: null, seenAt: null, createdAt: createdAt.toISOString() }]);
    expect(models.notification.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: '7' } }),
    );
  });

  it('listUserNotifications filters unreadOnly', async () => {
    models.notification.findAll.mockResolvedValue([]);
    await listUserNotifications(7, { unreadOnly: true });
    expect(models.notification.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: '7', readAt: null } }),
    );
  });

  it('listUserNotifications caps take at 100', async () => {
    models.notification.findAll.mockResolvedValue([]);
    await listUserNotifications(7, { take: 500 });
    expect(models.notification.findAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
  });

  it('countUnreadNotifications scopes to userId + unread', async () => {
    models.notification.count.mockResolvedValue(3);
    const count = await countUnreadNotifications(7);
    expect(count).toBe(3);
    expect(models.notification.count).toHaveBeenCalledWith({ where: { userId: '7', readAt: null } });
  });

  it('countUnseenNotifications scopes to userId + unseen', async () => {
    models.notification.count.mockResolvedValue(2);
    const count = await countUnseenNotifications(7);
    expect(count).toBe(2);
    expect(models.notification.count).toHaveBeenCalledWith({ where: { userId: '7', seenAt: null } });
  });

  it('markNotificationsBellSeen stamps seenAt without readAt', async () => {
    models.notification.update.mockResolvedValue([4]);
    const result = await markNotificationsBellSeen(7);
    expect(result).toEqual({ updated: 4 });
    expect(models.notification.update).toHaveBeenCalledWith(
      { seenAt: expect.any(Date) },
      { where: { userId: '7', seenAt: null } },
    );
    expect(invalidateMock).toHaveBeenCalledWith(7);
  });

  it('deleteUserNotification removes owned rows and projection entries', async () => {
    models.notification.destroy.mockResolvedValue(1);
    const deleted = await deleteUserNotification(7, 42);
    expect(deleted).toBe(true);
    expect(models.notification.destroy).toHaveBeenCalledWith({ where: { id: '42', userId: '7' } });
    expect(removeProjectionItemMock).toHaveBeenCalledWith(7, 'alert:42');
    expect(invalidateMock).toHaveBeenCalledWith(7);
  });

  it('deleteUserNotification returns false when no row matched', async () => {
    models.notification.destroy.mockResolvedValue(0);
    const deleted = await deleteUserNotification(7, 99);
    expect(deleted).toBe(false);
    expect(removeProjectionItemMock).not.toHaveBeenCalled();
  });

  it('markNotificationRead is idempotent (only touches unread rows owned by the actor)', async () => {
    models.notification.update.mockResolvedValue([1]);
    await markNotificationRead(7, 42);
    expect(models.notification.update).toHaveBeenCalledWith(
      { readAt: expect.any(Date), seenAt: expect.any(Date) },
      { where: { id: '42', userId: '7', readAt: null } },
    );
    expect(invalidateMock).toHaveBeenCalledWith(7);
  });

  it('markAllNotificationsRead returns the updated count', async () => {
    models.notification.update.mockResolvedValue([5]);
    const result = await markAllNotificationsRead(7);
    expect(result).toEqual({ updated: 5 });
    expect(invalidateMock).toHaveBeenCalledWith(7);
  });

  it('listAllUserNotifications maps rows with username and paginates', async () => {
    const createdAt = new Date('2026-09-16T00:00:00.000Z');
    models.notification.findAll.mockResolvedValue([
      {
        id: '9',
        userId: '3',
        title: 'Alert',
        body: 'Body',
        severity: 'info',
        href: null,
        source: 'workflow',
        metadataJson: null,
        readAt: null,
        seenAt: null,
        createdAt,
      },
    ]);
    models.notification.count.mockResolvedValue(1);
    models.user.findAll.mockImplementation(async (options: { attributes: string[] }) =>
      options.attributes.includes('username') ? [{ id: '3', username: 'admin' }] : [{ id: '3' }]);
    const result = await listAllUserNotifications({ page: 1, pageSize: 25, search: 'admin' });
    expect(result.items[0]).toMatchObject({ id: 9, userId: 3, username: 'admin', title: 'Alert' });
    expect(result.totalCount).toBe(1);
    const [listCall] = models.notification.findAll.mock.calls[0] as [{ where: Record<symbol, unknown[]>; offset: number; limit: number }];
    expect(listCall.offset).toBe(0);
    expect(listCall.limit).toBe(25);
    const or = Object.getOwnPropertySymbols(listCall.where).map((key) => listCall.where[key])[0];
    // title, body, and the user ids whose username matched
    expect(or).toHaveLength(3);
  });
});
