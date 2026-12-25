import { Op } from 'sequelize';
import { isControlPlaneSchemaMissing } from '../../db/controlPlaneMissingSchema';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserRecoveryCodeModel, getUserTotpModel } from './authSecuritySequelizeModels';

export type UserTotpRecord = { secretRef: string; confirmedAt: Date | null; createdAt: Date };

/** Undefined when the user has none, or when the table is not there yet (an upgrade in progress). */
export const findUserTotp = async (userId: number): Promise<UserTotpRecord | undefined> => {
  try {
    const row = await getUserTotpModel().findOne({
      attributes: ['secretRef', 'confirmedAt', 'createdAt'],
      where: { userId: toDbBigint(userId) },
      raw: true,
    });
    return row
      ? { secretRef: row.secretRef, confirmedAt: fromDbDate(row.confirmedAt), createdAt: fromDbDate(row.createdAt) as Date }
      : undefined;
  } catch (error) {
    if (await isControlPlaneSchemaMissing('base_user_totp')) return undefined;
    throw error;
  }
};

/** Stores an unconfirmed key in place of an earlier unconfirmed one. A confirmed key makes it fail (unique user). */
export const savePendingTotp = async (userId: number, secretRef: string): Promise<void> => {
  const user = { userId: toDbBigint(userId) };
  await getControlPlaneSequelize().transaction(async (transaction) => {
    await getUserTotpModel().destroy({ where: { ...user, confirmedAt: null }, transaction });
    const now = new Date();
    await getUserTotpModel().create({ ...user, secretRef, createdAt: now, updatedAt: now }, { transaction });
  });
};

/** Turns the pending key on and stores the first recovery codes with it. False when it is no longer pending. */
export const confirmPendingTotp = async (
  userId: number,
  secretRef: string,
  step: number,
  codeHashes: readonly string[],
): Promise<boolean> => getControlPlaneSequelize().transaction(async (transaction) => {
  const now = new Date();
  const user = { userId: toDbBigint(userId) };
  const [count] = await getUserTotpModel().update(
    { confirmedAt: now, lastUsedStep: String(step), updatedAt: now },
    { where: { ...user, secretRef, confirmedAt: null }, transaction },
  );
  if (count === 0) return false;
  await getUserRecoveryCodeModel().destroy({ where: user, transaction });
  await getUserRecoveryCodeModel().bulkCreate(codeHashes.map((codeHash) => ({ ...user, codeHash, createdAt: now })), { transaction });
  return true;
});

/** Takes a step for one use. False when this step, or a later one, was used already, by any request. */
export const claimTotpStep = async (userId: number, secretRef: string, step: number): Promise<boolean> => {
  const [count] = await getUserTotpModel().update(
    { lastUsedStep: String(step), updatedAt: new Date() },
    {
      where: {
        userId: toDbBigint(userId),
        secretRef,
        confirmedAt: { [Op.ne]: null },
        [Op.or]: [{ lastUsedStep: null }, { lastUsedStep: { [Op.lt]: String(step) } }],
      },
    },
  );
  return count > 0;
};

export const claimRecoveryCode = async (userId: number, codeHash: string): Promise<boolean> => {
  const [count] = await getUserRecoveryCodeModel().update(
    { usedAt: new Date() },
    { where: { userId: toDbBigint(userId), codeHash, usedAt: null } },
  );
  return count > 0;
};

export const replaceRecoveryCodes = async (userId: number, codeHashes: readonly string[]): Promise<void> => {
  const user = { userId: toDbBigint(userId) };
  const createdAt = new Date();
  await getControlPlaneSequelize().transaction(async (transaction) => {
    await getUserRecoveryCodeModel().destroy({ where: user, transaction });
    await getUserRecoveryCodeModel().bulkCreate(codeHashes.map((codeHash) => ({ ...user, codeHash, createdAt })), { transaction });
  });
};

export const countUnusedRecoveryCodes = (userId: number): Promise<number> =>
  getUserRecoveryCodeModel().count({ where: { userId: toDbBigint(userId), usedAt: null } });

/** Removes the key row and every recovery code. False when there was no key. */
export const deleteUserTotp = async (userId: number): Promise<boolean> => {
  const user = { userId: toDbBigint(userId) };
  return getControlPlaneSequelize().transaction(async (transaction) => {
    await getUserRecoveryCodeModel().destroy({ where: user, transaction });
    return (await getUserTotpModel().destroy({ where: user, transaction })) > 0;
  });
};
