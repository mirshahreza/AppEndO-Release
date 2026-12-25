import crypto from 'node:crypto';
import { logger } from '../../../core/logging/Logger';
import {
  claimRecoveryCode,
  claimTotpStep,
  confirmPendingTotp,
  countUnusedRecoveryCodes,
  deleteUserTotp,
  findUserTotp,
  replaceRecoveryCodes,
  savePendingTotp,
} from '../../domain/auth/userTotpRepository';
import {
  deletePlatformSecret,
  getPlatformSecret,
  setPlatformSecret,
} from '../../domain/security/credentialVault/platformSettingsVault';
import { resolveCredentialMasterKey } from '../../domain/security/credentialVault/credentialCrypto';
import { findUserIdEmailUsername } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { notifyAccountChange } from './accountChangeNotice.service';
import { registerLoginFailure, runLoginAttempt } from './loginAttempt.service';
import { assertOwnPassword } from './ownPassword.service';
import { logAuthEvent } from './sessionAudit.service';
import {
  buildOtpauthUri,
  findTotpStep,
  generateRecoveryCode,
  generateTotpSecret,
  parseSecondFactorCode,
} from './totp';
import type { AuthAuditEvent } from './types';

/**
 * #327 M1 — the authenticator app of a user. The key lives in the credential vault; the row names it. It is
 * given out once, at enrolment, and never logged.
 */
const VAULT_OWNER_TYPE = 'user_totp';
const VAULT_PURPOSE = 'totp_key';
const ISSUER = 'AppEndO';
const RECOVERY_CODE_COUNT = 10;
/** An unconfirmed key is worth nothing after this. */
export const TOTP_ENROLMENT_TTL_SECONDS = 10 * 60;

const WRONG_CODE_KEY = 'auth.public.wrongSecondFactorCode';

type OwnAccount = { userId: number; email?: string; audit: AuthAuditContext };

/** Bound to the user, so equal codes of two users never look alike. 80 random bits need no slow hash. */
const hashRecoveryCode = (userId: number, code: string): string =>
  crypto.createHash('sha256').update(`recovery-code:${userId}:${code.replace(/-/g, '')}`).digest('hex');

const newRecoveryCodes = (userId: number): { codes: string[]; hashes: string[] } => {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  return { codes, hashes: codes.map((code) => hashRecoveryCode(userId, code)) };
};

/** A key nobody can find any more is only clutter, so a failure here is logged and nothing else. */
const forgetKey = async (secretRef: string): Promise<void> => {
  try {
    await deletePlatformSecret(VAULT_OWNER_TYPE, secretRef, VAULT_PURPOSE);
  } catch (error) {
    logger.warn('Auth', 'An old authenticator key was not removed from the vault.', {
      reason: error instanceof Error ? error.name : 'unknown',
    });
  }
};

export const isSecondFactorOn = async (userId: number): Promise<boolean> =>
  Boolean((await findUserTotp(userId))?.confirmedAt);

/** The vault key of a user's authenticator, for the code that deletes the user. */
export const forgetSecondFactorKeyOf = async (userId: number): Promise<() => Promise<void>> => {
  const row = await findUserTotp(userId);
  return async () => {
    if (row) await forgetKey(row.secretRef);
  };
};

/** Uses the code up. Null when it is wrong, was used before, or the user has no second factor. */
export const useSecondFactorCode = async (userId: number, typed: string): Promise<'totp' | 'recovery' | null> => {
  const code = parseSecondFactorCode(typed);
  const row = code ? await findUserTotp(userId) : undefined;
  if (!code || !row?.confirmedAt) return null;
  if (code.kind === 'recovery') {
    return (await claimRecoveryCode(userId, hashRecoveryCode(userId, code.value))) ? 'recovery' : null;
  }
  const secret = await getPlatformSecret(VAULT_OWNER_TYPE, row.secretRef, VAULT_PURPOSE);
  if (!secret) throw new Error('The authenticator key is missing from the vault.');
  const step = findTotpStep(secret, code.value, Date.now());
  return step !== null && (await claimTotpStep(userId, row.secretRef, step)) ? 'totp' : null;
};

const wrongCode = (): HttpError => new HttpError(400, 'The code is wrong or was used already.', { errorKey: WRONG_CODE_KEY });

/** Runs a check of the signed-in user's code. Wrong codes count as failed sign-ins, like wrong passwords. */
const countedCodeCheck = async <T>(input: OwnAccount & { event: AuthAuditEvent }, check: () => Promise<T | null>): Promise<T> => {
  const attempt = { subject: { userId: input.userId }, ip: input.audit.ipAddress || 'unknown' };
  const outcome = await runLoginAttempt(attempt, async () => {
    const result = await check();
    if (result === null) await registerLoginFailure(attempt);
    return result;
  });
  if ('throttle' in outcome) {
    throw new HttpError(429, 'Too many failed attempts. Please retry later.', {
      errorKey: 'auth.public.tooManyLoginAttempts',
      retryAfterSeconds: outcome.throttle.retryAfterSeconds,
    });
  }
  if (outcome.result === null) {
    await logAuthEvent(input.audit, input.event, {
      userId: input.userId, email: input.email, success: false, reason: 'Wrong second factor code',
    });
    throw wrongCode();
  }
  return outcome.result;
};

export const assertOwnSecondFactor = (
  input: OwnAccount & { code: string; event: AuthAuditEvent },
): Promise<'totp' | 'recovery'> => countedCodeCheck(input, () => useSecondFactorCode(input.userId, input.code));

export const readSecondFactorStatus = async (userId: number) => {
  const row = await findUserTotp(userId);
  const enabled = Boolean(row?.confirmedAt);
  return {
    enabled,
    enabledAt: row?.confirmedAt?.toISOString() ?? null,
    recoveryCodesLeft: enabled ? await countUnusedRecoveryCodes(userId) : 0,
  };
};

const alreadyOn = (): HttpError => new HttpError(409, 'Two-step sign-in is already on.', {
  errorKey: 'auth.public.secondFactorAlreadyOn',
});

export const startTotpEnrolment = async (input: OwnAccount & { password: string }) => {
  const { userId, email, audit } = input;
  await assertOwnPassword({
    userId, email, password: input.password, audit, event: 'TOTP_ENABLED', mismatchMessage: 'Current password is incorrect.',
  });
  // First the password, so an open session alone cannot put somebody else's app on the account.
  const account = await findUserIdEmailUsername(userId);
  if (!account) throw new HttpError(404, 'User not found.');
  const previous = await findUserTotp(userId);
  if (previous?.confirmedAt) throw alreadyOn();

  try {
    resolveCredentialMasterKey();
  } catch (error) {
    logger.error('Auth', 'Two-step sign-in needs the credential master key.', { reason: error instanceof Error ? error.message : 'unknown' });
    throw new HttpError(503, 'Two-step sign-in is not ready on this server: its encryption key is not set.', {
      errorKey: 'auth.public.secondFactorUnavailable',
    });
  }
  const secret = generateTotpSecret();
  const secretRef = crypto.randomUUID();
  await setPlatformSecret(VAULT_OWNER_TYPE, secretRef, VAULT_PURPOSE, secret);
  try {
    await savePendingTotp(userId, secretRef);
  } catch (error) {
    await forgetKey(secretRef);
    if (await isSecondFactorOn(userId)) throw alreadyOn();
    throw error;
  }
  if (previous) await forgetKey(previous.secretRef);
  return {
    secret,
    otpauthUri: buildOtpauthUri({ issuer: ISSUER, account: account.email || account.username, secret }),
    expiresInSeconds: TOTP_ENROLMENT_TTL_SECONDS,
  };
};

export const confirmTotpEnrolment = async (input: OwnAccount & { code: string }): Promise<{ recoveryCodes: string[] }> => {
  const { userId, email, audit } = input;
  const row = await findUserTotp(userId);
  if (row?.confirmedAt) throw alreadyOn();
  if (!row || row.createdAt.getTime() + TOTP_ENROLMENT_TTL_SECONDS * 1000 <= Date.now()) {
    throw new HttpError(400, 'The setup took too long. Start again.', { errorKey: 'auth.public.secondFactorSetupExpired' });
  }
  const step = await countedCodeCheck({ userId, email, audit, event: 'TOTP_ENABLED' }, async () => {
    const code = parseSecondFactorCode(input.code);
    const secret = await getPlatformSecret(VAULT_OWNER_TYPE, row.secretRef, VAULT_PURPOSE);
    return code?.kind === 'totp' && secret ? findTotpStep(secret, code.value, Date.now()) : null;
  });
  const { codes, hashes } = newRecoveryCodes(userId);
  if (!(await confirmPendingTotp(userId, row.secretRef, step, hashes))) throw wrongCode();
  await logAuthEvent(audit, 'TOTP_ENABLED', { userId, email, success: true });
  notifyAccountChange(userId, 'second-factor-on');
  return { recoveryCodes: codes };
};

/** The code in the request is itself the fresh proof, so this needs no earlier recent sign-in. */
export const renewRecoveryCodes = async (input: OwnAccount & { code: string }): Promise<{ recoveryCodes: string[] }> => {
  await assertOwnSecondFactor({ ...input, event: 'RECOVERY_CODES_RENEWED' });
  const { codes, hashes } = newRecoveryCodes(input.userId);
  await replaceRecoveryCodes(input.userId, hashes);
  await logAuthEvent(input.audit, 'RECOVERY_CODES_RENEWED', { userId: input.userId, email: input.email, success: true });
  notifyAccountChange(input.userId, 'recovery-codes-renewed');
  return { recoveryCodes: codes };
};

/** Asks for the password and a code: together a full sign-in, so no earlier recent sign-in is needed. */
export const turnSecondFactorOff = async (input: OwnAccount & { password: string; code: string }): Promise<void> => {
  const { userId, email, audit } = input;
  await assertOwnPassword({
    userId, email, password: input.password, audit, event: 'TOTP_DISABLED', mismatchMessage: 'Current password is incorrect.',
  });
  await assertOwnSecondFactor({ userId, email, audit, code: input.code, event: 'TOTP_DISABLED' });
  await removeSecondFactor(userId);
  await logAuthEvent(audit, 'TOTP_DISABLED', { userId, email, success: true });
  notifyAccountChange(userId, 'second-factor-off');
};

/** For an administrator or the operator's command line. The caller checks the right and writes the event. */
export const removeSecondFactor = async (userId: number): Promise<boolean> => {
  const row = await findUserTotp(userId);
  if (!row) return false;
  await deleteUserTotp(userId);
  await forgetKey(row.secretRef);
  return Boolean(row.confirmedAt);
};
