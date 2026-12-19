import { fn, col, Op } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserNotificationDigestItemModel, type UserNotificationDigestItemAttributes } from './userSequelizeModels';

/**
 * HWF-4.2 — EMAIL+digest queue. An item lands here instead of an immediate send when the user's
 * preference for its eventType is `channel: 'EMAIL', digest: true`; `notificationDigestScanner.ts`
 * periodically batches a user's pending items into one summary email and stamps `sentAt`.
 */
type UserNotificationDigestItemRecord = {
  id: number;
  userId: number;
  title: string;
  body: string;
  href: string | null;
  source: string;
  metadataJson: string | null;
  createdAt: string;
  sentAt: string | null;
};

const mapRow = (row: UserNotificationDigestItemAttributes): UserNotificationDigestItemRecord => ({
  id: fromDbId(row.id),
  userId: fromDbId(row.userId),
  title: row.title,
  body: row.body,
  href: row.href,
  source: row.source,
  metadataJson: row.metadataJson,
  createdAt: (fromDbDate(row.createdAt) as Date).toISOString(),
  sentAt: fromDbDate(row.sentAt)?.toISOString() ?? null,
});

export async function queueNotificationDigestItem(input: { userId: number; title: string; body: string; href?: string | null; source: string; metadata?: unknown }): Promise<UserNotificationDigestItemRecord> {
  const created = await getUserNotificationDigestItemModel().create({
    userId: toDbBigint(input.userId),
    title: input.title,
    body: input.body,
    href: input.href ?? null,
    source: input.source,
    metadataJson: input.metadata === undefined ? null : JSON.stringify(input.metadata),
  });
  const row = await getUserNotificationDigestItemModel().findOne({ where: { id: created.get('id') }, raw: true });
  return mapRow(row as UserNotificationDigestItemAttributes);
}

/** Escalation-scanner-style source query (doc 07 section 5's shape, not its domain) — every distinct user with at least one pending (`sentAt: null`) digest item, oldest-pending-first so the scanner can decide per user whether that user's digest window has elapsed. */
export async function listUsersWithPendingDigestItems(): Promise<Array<{ userId: number; oldestPendingCreatedAt: string }>> {
  const rows = (await getUserNotificationDigestItemModel().findAll({
    attributes: ['userId', [fn('MIN', col('created_at')), 'oldestCreatedAt']],
    where: { sentAt: null },
    group: ['user_id'],
    raw: true,
  })) as unknown as Array<{ userId: unknown; oldestCreatedAt: unknown }>;
  return rows.flatMap((r) => {
    const oldest = fromDbDate(r.oldestCreatedAt);
    return oldest ? [{ userId: fromDbId(r.userId), oldestPendingCreatedAt: oldest.toISOString() }] : [];
  });
}

export async function listPendingDigestItemsForUser(userId: number): Promise<UserNotificationDigestItemRecord[]> {
  const rows = await getUserNotificationDigestItemModel().findAll({
    where: { userId: toDbBigint(userId), sentAt: null },
    order: [['createdAt', 'ASC']],
    raw: true,
  });
  return rows.map(mapRow);
}

export async function markNotificationDigestItemsSent(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await getUserNotificationDigestItemModel().update(
    { sentAt: new Date() },
    { where: { id: { [Op.in]: ids.map((id) => toDbBigint(id)) } } },
  );
}
