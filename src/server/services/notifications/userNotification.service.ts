import { Op, type WhereOptions } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { containsLiteral } from '../../db/controlPlaneTextFilters';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import {
  getUserModel,
  getUserNotificationModel,
  type UserNotificationAttributes,
} from '../../domain/users/userSequelizeModels';
import { listRoleMemberSummaries } from '../../domain/users/userRoleRepository';
import { invalidatePersonalInboxProjection } from '../personal-inbox/personalInboxProjectionInvalidate';
import {
  patchPersonalInboxProjectionAttention,
  removePersonalInboxProjectionItem,
} from '../personal-inbox/personalInboxProjectionSync';

type CreateUserNotificationInput = {
  userId: number;
  title: string;
  body: string;
  severity?: string;
  href?: string | null;
  source?: string;
  metadata?: unknown;
};

const parsePositiveInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
};

export async function createUserNotification(input: CreateUserNotificationInput): Promise<{ id: number }> {
  const row = await getUserNotificationModel().create({
    userId: toDbBigint(input.userId),
    title: input.title,
    body: input.body,
    severity: input.severity?.trim() || 'info',
    href: input.href ?? null,
    source: input.source?.trim() || 'workflow',
    metadataJson: input.metadata === undefined ? null : JSON.stringify(input.metadata),
  });
  invalidatePersonalInboxProjection(input.userId);
  return { id: fromDbId(row.get('id')) };
}

async function createNotificationsForRole(input: {
  roleId: string;
  title: string;
  body: string;
  severity?: string;
  href?: string | null;
  source?: string;
  metadata?: unknown;
}): Promise<{ created: number; userIds: number[] }> {
  const listed = await listRoleMemberSummaries(input.roleId);
  if ('roleMissing' in listed) {
    return { created: 0, userIds: [] };
  }
  const userIds = listed.members
    .map((m) => parsePositiveInt(m.userId))
    .filter((id): id is number => id !== null);
  const unique = [...new Set(userIds)];
  for (const userId of unique) {
    await createUserNotification({
      userId,
      title: input.title,
      body: input.body,
      severity: input.severity,
      href: input.href,
      source: input.source,
      metadata: input.metadata,
    });
  }
  return { created: unique.length, userIds: unique };
}

type UserNotificationRecord = {
  id: number;
  title: string;
  body: string;
  severity: string;
  href: string | null;
  source: string;
  metadataJson: string | null;
  readAt: string | null;
  seenAt: string | null;
  createdAt: string;
};

const isoOrNull = (value: unknown): string | null => fromDbDate(value)?.toISOString() ?? null;

const mapNotificationRow = (row: UserNotificationAttributes): UserNotificationRecord => ({
  id: fromDbId(row.id),
  title: row.title,
  body: row.body,
  severity: row.severity,
  href: row.href,
  source: row.source,
  metadataJson: row.metadataJson,
  readAt: isoOrNull(row.readAt),
  seenAt: isoOrNull(row.seenAt),
  createdAt: isoOrNull(row.createdAt) as string,
});

export async function getUserNotificationForUser(
  userId: number,
  notificationId: number,
): Promise<UserNotificationRecord | null> {
  const row = await getUserNotificationModel().findOne({
    where: { id: toDbBigint(notificationId), userId: toDbBigint(userId) },
    raw: true,
  });
  return row ? mapNotificationRow(row) : null;
}

export async function listUserNotifications(userId: number, options?: { unreadOnly?: boolean; skip?: number; take?: number }): Promise<UserNotificationRecord[]> {
  const rows = await getUserNotificationModel().findAll({
    where: { userId: toDbBigint(userId), ...(options?.unreadOnly ? { readAt: null } : {}) },
    order: [['createdAt', 'DESC']],
    offset: options?.skip ?? 0,
    limit: Math.min(options?.take ?? 20, 100),
    raw: true,
  });
  return rows.map(mapNotificationRow);
}

export async function countUnreadNotifications(userId: number): Promise<number> {
  return getUserNotificationModel().count({ where: { userId: toDbBigint(userId), readAt: null } });
}

/** MSGI F1 — shell bell badge: rows the user has not opened the bell for since arrival. */
export async function countUnseenNotifications(userId: number): Promise<number> {
  return getUserNotificationModel().count({ where: { userId: toDbBigint(userId), seenAt: null } });
}

/** Stamp `seen_at` when the bell panel opens; does not set `read_at`. */
export async function markNotificationsBellSeen(userId: number): Promise<{ updated: number }> {
  const now = new Date();
  const [updated] = await getUserNotificationModel().update(
    { seenAt: now },
    { where: { userId: toDbBigint(userId), seenAt: null } },
  );
  invalidatePersonalInboxProjection(userId);
  return { updated };
}

/** No-op (not an error) if the notification doesn't belong to `userId` or is already read — mark-read is idempotent by construction. */
/** Returns false when the row does not exist or belongs to another user — delete is idempotent by construction. */
export async function deleteUserNotification(userId: number, notificationId: number): Promise<boolean> {
  const deleted = await getUserNotificationModel().destroy({
    where: { id: toDbBigint(notificationId), userId: toDbBigint(userId) },
  });
  if (deleted === 0) {
    return false;
  }
  await removePersonalInboxProjectionItem(userId, `alert:${notificationId}`);
  invalidatePersonalInboxProjection(userId);
  return true;
}

export async function markNotificationUnread(userId: number, notificationId: number): Promise<void> {
  await getUserNotificationModel().update(
    { readAt: null },
    { where: { id: toDbBigint(notificationId), userId: toDbBigint(userId) } },
  );
  await patchPersonalInboxProjectionAttention(userId, `alert:${notificationId}`, 'unread');
  invalidatePersonalInboxProjection(userId);
}

export async function markNotificationRead(userId: number, notificationId: number): Promise<void> {
  const now = new Date();
  const byId = { id: toDbBigint(notificationId), userId: toDbBigint(userId) };
  await getUserNotificationModel().update({ readAt: now, seenAt: now }, { where: { ...byId, readAt: null } });
  await getUserNotificationModel().update(
    { seenAt: now },
    { where: { ...byId, readAt: { [Op.ne]: null }, seenAt: null } },
  );
  await patchPersonalInboxProjectionAttention(userId, `alert:${notificationId}`, 'none');
  invalidatePersonalInboxProjection(userId);
}

export async function markAllNotificationsRead(userId: number): Promise<{ updated: number }> {
  const now = new Date();
  const byUser = { userId: toDbBigint(userId) };
  const [updated] = await getUserNotificationModel().update(
    { readAt: now, seenAt: now },
    { where: { ...byUser, readAt: null } },
  );
  await getUserNotificationModel().update(
    { seenAt: now },
    { where: { ...byUser, readAt: { [Op.ne]: null }, seenAt: null } },
  );
  invalidatePersonalInboxProjection(userId);
  return { updated };
}

const ADMIN_LIST_DEFAULT_PAGE_SIZE = 25;
const ADMIN_LIST_MAX_PAGE_SIZE = 100;

export type ListAllUserNotificationsQuery = {
  search?: string;
  userId?: number;
  unreadOnly?: boolean;
  source?: string;
  page?: number;
  pageSize?: number;
};

type UserNotificationAdminRecord = UserNotificationRecord & {
  userId: number;
  username: string;
};

const buildAdminNotificationListWhere = async (
  query: ListAllUserNotificationsQuery,
): Promise<WhereOptions<UserNotificationAttributes>> => {
  const where: Record<string | symbol, unknown> = {};
  if (query.userId !== undefined) {
    where.userId = toDbBigint(query.userId);
  }
  if (query.unreadOnly) {
    where.readAt = null;
  }
  const source = query.source?.trim();
  if (source) {
    where.source = source;
  }
  const search = query.search?.trim();
  if (search) {
    const matchingUsers = await getUserModel().findAll({
      attributes: ['id'],
      where: { username: containsLiteral(search) },
      raw: true,
    });
    where[Op.or] = [
      { title: containsLiteral(search) },
      { body: containsLiteral(search) },
      ...(matchingUsers.length > 0 ? [{ userId: { [Op.in]: matchingUsers.map((row) => String(row.id)) } }] : []),
    ];
  }
  return where as WhereOptions<UserNotificationAttributes>;
};

const withUsernames = async (rows: UserNotificationAttributes[]): Promise<UserNotificationAdminRecord[]> => {
  const usernameById = await loadUsernameMap(rows.map((row) => fromDbId(row.userId)));
  return rows.map((row) => ({
    ...mapNotificationRow(row),
    userId: fromDbId(row.userId),
    username: usernameById.get(fromDbId(row.userId)) ?? '',
  }));
};

/** ADMIN Records — cross-user browse of live in-app bell rows (`base_user_notifications`). */
export async function listAllUserNotifications(
  query: ListAllUserNotificationsQuery = {},
): Promise<{ items: UserNotificationAdminRecord[]; totalCount: number; page: number; pageSize: number }> {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(
    Math.max(1, query.pageSize ?? ADMIN_LIST_DEFAULT_PAGE_SIZE),
    ADMIN_LIST_MAX_PAGE_SIZE,
  );
  const where = await buildAdminNotificationListWhere(query);
  const skip = (page - 1) * pageSize;

  const [rows, totalCount] = await Promise.all([
    getUserNotificationModel().findAll({
      where,
      order: [['createdAt', 'DESC']],
      offset: skip,
      limit: pageSize,
      raw: true,
    }),
    getUserNotificationModel().count({ where }),
  ]);

  return {
    items: await withUsernames(rows),
    totalCount,
    page,
    pageSize,
  };
}

export async function getUserNotificationByIdAdmin(notificationId: number): Promise<UserNotificationAdminRecord | null> {
  const row = await getUserNotificationModel().findOne({ where: { id: toDbBigint(notificationId) }, raw: true });
  if (!row) {
    return null;
  }
  const [record] = await withUsernames([row]);
  return record ?? null;
}

export { parsePositiveInt as parseNotificationUserId };
