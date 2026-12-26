import type { ControlPlaneDbProvider } from './controlPlaneDatabase';
import { getControlPlaneSequelize } from './controlPlaneSequelize';
import { addMissingColumns, ensureControlPlaneOwnedTables } from './controlPlaneOwnedTables';

/**
 * #327 — the token version of `base_users`, the attempt count of `base_otp_challenges`, and the tables of the
 * sign-in counters and the second factor, on a database created before them. On SQL Server `changes/0040` does this.
 */
export const ensureAuthSecuritySchema = async (provider: ControlPlaneDbProvider): Promise<void> => {
  if (provider === 'sqlserver') return;
  const { getOtpChallengeModel, getUserModel } = await import('../domain/users/userSequelizeModels');
  const { getAuthThrottleModel, getUserRecoveryCodeModel, getUserTotpModel } = await import('../domain/auth/authSecuritySequelizeModels');
  await addMissingColumns(getUserModel, ['token_version']);
  await addMissingColumns(getOtpChallengeModel, ['attempt_count']);
  await ensureControlPlaneOwnedTables(getControlPlaneSequelize(), [getAuthThrottleModel, getUserTotpModel, getUserRecoveryCodeModel]);
};
