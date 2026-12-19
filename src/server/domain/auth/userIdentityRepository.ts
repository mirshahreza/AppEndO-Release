import { fromDbDate, fromDbId, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import { getUserIdentityModel, type UserIdentityAttributes } from '../users/userSequelizeModels';

const identityAttributes: Array<keyof UserIdentityAttributes> = [
  'id',
  'userId',
  'providerId',
  'providerKind',
  'subject',
  'email',
  'emailVerified',
  'profileJson',
  'linkedAt',
  'lastLoginAt',
];

const toIdentityRow = (row: UserIdentityAttributes) => ({
  id: fromDbId(row.id),
  user_id: fromDbId(row.userId),
  provider_id: row.providerId,
  provider_kind: row.providerKind,
  subject: row.subject,
  email: row.email,
  email_verified: Boolean(row.emailVerified),
  profile_json: row.profileJson,
  linked_at: fromDbDate(row.linkedAt),
  last_login_at: fromDbDate(row.lastLoginAt),
});

export const createUserIdentity = async (input: {
  userId: number;
  providerId: string;
  providerKind: string;
  subject: string;
  email?: string | null;
  emailVerified?: boolean;
  profileJson?: string | null;
  actorId?: number | null;
}) => {
  const actor = toDbBigintOrNull(input.actorId ?? null);
  await getUserIdentityModel().create({
    userId: toDbBigint(input.userId),
    providerId: input.providerId,
    providerKind: input.providerKind,
    subject: input.subject,
    email: input.email ?? null,
    emailVerified: input.emailVerified ?? false,
    profileJson: input.profileJson ?? null,
    createdBy: actor,
    updatedBy: actor,
  });
};

export const touchUserIdentityLogin = async (identityId: number) => {
  const now = new Date();
  await getUserIdentityModel().update(
    { lastLoginAt: now, updatedAt: now },
    { where: { id: toDbBigint(identityId) } },
  );
};

export const findUserIdentityRowByProviderSubject = async (providerId: string, subject: string) => {
  const row = await getUserIdentityModel().findOne({
    attributes: identityAttributes,
    where: { providerId, subject },
    raw: true,
  });
  return row ? toIdentityRow(row) : undefined;
};

export const listUserIdentitiesForUser = async (userId: number) => {
  const rows = await getUserIdentityModel().findAll({
    attributes: identityAttributes,
    where: { userId: toDbBigint(userId) },
    order: [['linkedAt', 'ASC']],
    raw: true,
  });
  return rows.map(toIdentityRow);
};

export const deleteUserIdentitiesForUser = async (userId: number) => {
  await getUserIdentityModel().destroy({ where: { userId: toDbBigint(userId) } });
};

export const deleteUserIdentitiesForProvider = async (providerId: string) => {
  await getUserIdentityModel().destroy({ where: { providerId } });
};

const upsertUserIdentity = async (input: {
  userId: number;
  providerId: string;
  providerKind: string;
  subject: string;
  email?: string | null;
  emailVerified?: boolean;
  profileJson?: string | null;
  actorId?: number | null;
}) => {
  const actor = toDbBigintOrNull(input.actorId ?? null);
  const now = new Date();
  await updateOrCreateRow(
    getUserIdentityModel(),
    { providerId: input.providerId, subject: input.subject },
    {
      userId: toDbBigint(input.userId),
      providerId: input.providerId,
      providerKind: input.providerKind,
      subject: input.subject,
      email: input.email ?? null,
      emailVerified: input.emailVerified ?? false,
      profileJson: input.profileJson ?? null,
      createdBy: actor,
      updatedBy: actor,
    },
    {
      userId: toDbBigint(input.userId),
      email: input.email ?? null,
      emailVerified: input.emailVerified ?? false,
      profileJson: input.profileJson ?? null,
      lastLoginAt: now,
      updatedBy: actor,
      updatedAt: now,
    },
  );
};

export const findUserIdentityByProviderSubject = async (providerId: string, subject: string) => {
  const row = await getUserIdentityModel().findOne({
    attributes: ['userId', 'subject'],
    where: { providerId, subject },
    raw: true,
  });
  if (!row) return undefined;
  return { user_id: fromDbId(row.userId), subject: row.subject };
};

const findUserIdentityUserIdByProviderSubject = async (providerId: string, subject: string) => {
  const row = await getUserIdentityModel().findOne({
    attributes: ['userId'],
    where: { providerId, subject },
    raw: true,
  });
  if (!row) return undefined;
  return { user_id: fromDbId(row.userId) };
};
