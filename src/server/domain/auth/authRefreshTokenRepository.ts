import { Op } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { clientIpBucket } from '../../utils/clientIpBucket';
import { getAuthRefreshTokenModel } from '../users/userSequelizeModels';
import { raiseTokenVersion } from '../users/userTokenVersion';

export const persistRefreshToken = async (input: {
  userId: number;
  jti: string;
  tokenHash: string;
  expiresAt: number;
  userAgent: string | null;
  ipAddress: string | null;
}) => {
  await getAuthRefreshTokenModel().create({
    tokenJti: input.jti,
    userId: toDbBigint(input.userId),
    tokenHash: input.tokenHash,
    expiresAt: toDbBigint(input.expiresAt),
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });
};

export const revokeRefreshToken = async (jti: string) => {
  await getAuthRefreshTokenModel().update(
    { revokedAt: new Date() },
    { where: { tokenJti: jti, revokedAt: null } },
  );
};

export const findRefreshTokenByJti = async (jti: string) => {
  const row = await getAuthRefreshTokenModel().findOne({
    attributes: ['tokenJti', 'userId', 'tokenHash', 'expiresAt', 'revokedAt', 'replacedByJti'],
    where: { tokenJti: jti },
    raw: true,
  });
  if (!row) return undefined;
  return {
    token_jti: row.tokenJti,
    user_id: fromDbId(row.userId),
    token_hash: row.tokenHash,
    expires_at: Number(row.expiresAt),
    revoked_at: fromDbDate(row.revokedAt),
    replaced_by_jti: row.replacedByJti,
  };
};

export const listRefreshTokensForUser = async (userId: number) => {
  const rows = await getAuthRefreshTokenModel().findAll({
    attributes: ['tokenJti', 'userId', 'expiresAt', 'createdAt', 'revokedAt', 'replacedByJti', 'userAgent', 'ipAddress'],
    where: { userId: toDbBigint(userId) },
    order: [['createdAt', 'DESC']],
    raw: true,
  });
  return rows.map((row) => ({
    token_jti: row.tokenJti,
    user_id: fromDbId(row.userId),
    expires_at: Number(row.expiresAt),
    created_at: fromDbDate(row.createdAt),
    revoked_at: fromDbDate(row.revokedAt),
    replaced_by_jti: row.replacedByJti,
    user_agent: row.userAgent,
    ip_address: row.ipAddress,
  }));
};

export const findRefreshTokenSession = async (jti: string) => {
  const row = await getAuthRefreshTokenModel().findOne({
    attributes: ['userId', 'revokedAt'],
    where: { tokenJti: jti },
    raw: true,
  });
  if (!row) return undefined;
  return { user_id: fromDbId(row.userId), revoked_at: fromDbDate(row.revokedAt) };
};

export const revokeAllUserRefreshTokensExcept = async (userId: number, exceptJti: string | null) => {
  const [count] = await getAuthRefreshTokenModel().update(
    { revokedAt: new Date() },
    {
      where: {
        userId: toDbBigint(userId),
        revokedAt: null,
        ...(exceptJti ? { tokenJti: { [Op.ne]: exceptJti } } : {}),
      },
    },
  );
  // The kept session gets a token of the new version at its next refresh.
  await raiseTokenVersion(userId);
  return count;
};

/** Whether the user got a session from the same network (IPv6: the same /64) since `since`. */
export const hasRecentSessionFromIp = async (userId: number, ip: string, since: Date): Promise<boolean> => {
  const rows = await getAuthRefreshTokenModel().findAll({
    attributes: ['ipAddress'],
    where: { userId: toDbBigint(userId), createdAt: { [Op.gte]: since } },
    order: [['id', 'DESC']],
    limit: 50,
    raw: true,
  });
  const here = clientIpBucket(ip);
  return rows.some((row) => Boolean(row.ipAddress) && clientIpBucket(row.ipAddress) === here);
};

/** Marks the token used and names its successor. False when another request already did, or it is revoked. */
export const consumeRefreshToken = async (jti: string, replacedByJti: string): Promise<boolean> => {
  const [count] = await getAuthRefreshTokenModel().update(
    { revokedAt: new Date(), replacedByJti },
    { where: { tokenJti: jti, revokedAt: null } },
  );
  return count > 0;
};
