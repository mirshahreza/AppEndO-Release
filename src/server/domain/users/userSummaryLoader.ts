import { Op } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserModel, getUserProfileModel } from './userSequelizeModels';

/** Username, email and the profile fields lists show next to a user id. */
export type UserSummary = {
  id: number;
  username: string;
  email: string | null;
  firstname: string | null;
  lastname: string | null;
  profileImageMime: string | null;
  profileImageSize: number | null;
  profileUpdatedAt: Date | null;
};

/** Loads user summaries by id from base_users and base_user_profiles. */
export const loadUserSummaries = async (
  userIds: ReadonlyArray<number | string | bigint | null | undefined>,
): Promise<Map<number, UserSummary>> => {
  const ids = [...new Set(
    userIds
      .filter((id): id is number | string | bigint => id !== null && id !== undefined)
      .map((id) => String(id)),
  )];
  if (ids.length === 0) return new Map();
  const [users, profiles] = await Promise.all([
    getUserModel().findAll({
      attributes: ['id', 'username', 'email'],
      where: { id: { [Op.in]: ids } },
      raw: true,
    }),
    getUserProfileModel().findAll({
      attributes: ['userId', 'firstname', 'lastname', 'profileImageMime', 'profileImageSize', 'updatedAt'],
      where: { userId: { [Op.in]: ids } },
      raw: true,
    }),
  ]);
  const profileByUser = new Map(profiles.map((profile) => [fromDbId(profile.userId), profile]));
  return new Map(users.map((user) => {
    const id = fromDbId(user.id);
    const profile = profileByUser.get(id);
    const size = profile?.profileImageSize;
    return [id, {
      id,
      username: user.username,
      email: user.email,
      firstname: profile?.firstname ?? null,
      lastname: profile?.lastname ?? null,
      profileImageMime: profile?.profileImageMime ?? null,
      profileImageSize: size === null || size === undefined ? null : Number(size),
      profileUpdatedAt: fromDbDate(profile?.updatedAt ?? null),
    }];
  }));
};

/** True when a `base_users` row with this id exists. */
export const userIdExists = async (userId: number): Promise<boolean> => {
  const row = await getUserModel().findOne({ attributes: ['id'], where: { id: toDbBigint(userId) }, raw: true });
  return row !== null;
};
