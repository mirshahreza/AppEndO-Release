import { Op } from 'sequelize';
import { fromDbDate, fromDbId, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { incrementColumn } from '../../db/controlPlaneTableModel';
import { getOtpChallengeModel } from '../users/userSequelizeModels';

export type OtpPurpose = 'LOGIN' | 'SECOND_FACTOR' | 'VERIFY_EMAIL' | 'RESET_PASSWORD' | 'CHANGE_EMAIL';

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

/** Takes one try from the challenge. False when it is used or has no tries left. */
export const countOtpAttempt = async (challengeId: number, maxAttempts: number): Promise<boolean> => {
  const [count] = await getOtpChallengeModel().update(
    { attemptCount: incrementColumn('attempt_count') as unknown as number },
    { where: { id: toDbBigint(challengeId), usedAt: null, attemptCount: { [Op.lt]: maxAttempts } } },
  );
  return count > 0;
};

/** False when another request used the challenge first. */
export const markOtpChallengeUsed = async (challengeId: number): Promise<boolean> => {
  const [count] = await getOtpChallengeModel().update(
    { usedAt: new Date() },
    { where: { id: toDbBigint(challengeId), usedAt: null } },
  );
  return count > 0;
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
