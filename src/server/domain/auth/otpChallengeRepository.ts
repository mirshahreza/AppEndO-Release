import { fromDbDate, fromDbId, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { getOtpChallengeModel } from '../users/userSequelizeModels';

export type OtpPurpose = 'LOGIN' | 'VERIFY_EMAIL' | 'RESET_PASSWORD';

export const deleteActiveOtpChallenges = async (userId: number, purpose: OtpPurpose) => {
  await getOtpChallengeModel().destroy({
    where: { userId: toDbBigint(userId), purpose, usedAt: null },
  });
};

export const insertOtpChallenge = async (input: {
  userId: number;
  purpose: OtpPurpose;
  channel: string;
  target: string;
  otpHash: string;
  expiresAt: Date;
  createdBy?: number | null;
}) => {
  const row = await getOtpChallengeModel().create({
    userId: toDbBigint(input.userId),
    purpose: input.purpose,
    channel: input.channel,
    target: input.target,
    otpHash: input.otpHash,
    expiresAt: input.expiresAt,
    createdBy: toDbBigintOrNull(input.createdBy ?? null),
  });
  return { id: fromDbId(row.get('id')) };
};

export const findOtpChallengeById = async (challengeId: number) => {
  const row = await getOtpChallengeModel().findOne({
    attributes: ['id', 'userId', 'purpose', 'target', 'otpHash', 'expiresAt', 'usedAt'],
    where: { id: toDbBigint(challengeId) },
    raw: true,
  });
  if (!row || row.userId === null) return undefined;
  return {
    id: fromDbId(row.id),
    user_id: fromDbId(row.userId),
    purpose: row.purpose as OtpPurpose,
    target: row.target,
    otp_hash: row.otpHash,
    expires_at: fromDbDate(row.expiresAt) as Date,
    used_at: fromDbDate(row.usedAt),
  };
};

export const markOtpChallengeUsed = async (challengeId: number) => {
  await getOtpChallengeModel().update(
    { usedAt: new Date() },
    { where: { id: toDbBigint(challengeId) } },
  );
};

export const findActiveOtpChallengeByHash = async (purpose: OtpPurpose, otpHash: string) => {
  const row = await getOtpChallengeModel().findOne({
    attributes: ['id', 'userId', 'target', 'expiresAt', 'usedAt'],
    where: { purpose, otpHash, usedAt: null },
    order: [['id', 'DESC']],
    raw: true,
  });
  if (!row || row.userId === null) return undefined;
  return {
    id: fromDbId(row.id),
    user_id: fromDbId(row.userId),
    target: row.target,
    expires_at: fromDbDate(row.expiresAt) as Date,
    used_at: fromDbDate(row.usedAt),
  };
};
