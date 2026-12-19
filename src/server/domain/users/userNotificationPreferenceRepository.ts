import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import {
  getUserNotificationPreferenceModel,
  type UserNotificationPreferenceAttributes,
} from './userSequelizeModels';

/**
 * HWF-4.2 — per-user, per-event-type notification channel preference. No row for
 * (userId, eventType) means the untouched default (IN_APP, immediate) — opt-in only.
 */
type UserNotificationPreferenceRecord = {
  id: number;
  userId: number;
  eventType: string;
  channel: 'IN_APP' | 'EMAIL';
  digest: boolean;
  createdAt: string;
  updatedAt: string;
};

const mapRow = (row: UserNotificationPreferenceAttributes): UserNotificationPreferenceRecord => ({
  id: fromDbId(row.id),
  userId: fromDbId(row.userId),
  eventType: row.eventType,
  channel: row.channel === 'EMAIL' ? 'EMAIL' : 'IN_APP',
  digest: Boolean(row.digest),
  createdAt: (fromDbDate(row.createdAt) as Date).toISOString(),
  updatedAt: (fromDbDate(row.updatedAt) as Date).toISOString(),
});

const findPreferenceRow = (userId: number, eventType: string) =>
  getUserNotificationPreferenceModel().findOne({ where: { userId: toDbBigint(userId), eventType }, raw: true });

export async function getUserNotificationPreference(userId: number, eventType: string): Promise<UserNotificationPreferenceRecord | undefined> {
  const row = await findPreferenceRow(userId, eventType);
  return row ? mapRow(row) : undefined;
}

export async function listUserNotificationPreferences(userId: number): Promise<UserNotificationPreferenceRecord[]> {
  const rows = await getUserNotificationPreferenceModel().findAll({
    where: { userId: toDbBigint(userId) },
    order: [['eventType', 'ASC']],
    raw: true,
  });
  return rows.map(mapRow);
}

export async function upsertUserNotificationPreference(input: { userId: number; eventType: string; channel: 'IN_APP' | 'EMAIL'; digest: boolean }): Promise<UserNotificationPreferenceRecord> {
  await updateOrCreateRow(
    getUserNotificationPreferenceModel(),
    { userId: toDbBigint(input.userId), eventType: input.eventType },
    { channel: input.channel, digest: input.digest },
    { channel: input.channel, digest: input.digest },
  );
  return mapRow((await findPreferenceRow(input.userId, input.eventType)) as UserNotificationPreferenceAttributes);
}

/** No-op (not an error) if the caller never had a preference for this eventType — deleting reverts to the untouched IN_APP/immediate default, so idempotent-by-construction matches that semantic. */
export async function deleteUserNotificationPreference(userId: number, eventType: string): Promise<void> {
  await getUserNotificationPreferenceModel().destroy({ where: { userId: toDbBigint(userId), eventType } });
}
