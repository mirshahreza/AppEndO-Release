import { comparePasswordOrDummy, hashPassword, needsPasswordRehash } from '../../utils/bcryptAsync';

import { NON_SELF_DELETABLE_ROLES } from '../../../shared/api/contracts/roles/constants';

import {
  findAuthUserById,
  findAuthUserRecordById,
  findUserIdBuiltin,
  findUserIdEmailUsername,
  replacePasswordHashOfSamePassword,
  revokeUserRefreshTokens,
  updateUserPasswordHash,
} from '../../domain/users/userRepository';
import { getCurrentUserProfile } from '../../domain/users/userProfileRepository';
import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import { setCachedUserRoles } from '../../domain/users/userRolesCache';
import { logger } from '../../../core/logging/Logger';
import { LOGIN_AS_SESSION_TTL_SECONDS } from '../../constants/auth';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { sendEmail } from '../email/email.service';
import { resolveAndCacheSessionContext } from '../attributes/sessionContext.service';
import { assertMayManageUser } from '../users/assertMayManageUser';
import { notifyAccountChange } from './accountChangeNotice.service';
import {
  clearLoginFailures,
  registerLoginFailure,
  reserveOtpSend,
  runLoginAttempt,
  type LoginAttempt,
  type LoginThrottleDecision,
} from './loginAttempt.service';
import { assertOwnPassword } from './ownPassword.service';
import { assertPasswordPolicy } from './passwordPolicy';
import { issueSessionTokens } from './refreshToken.service';
import { logAuthEvent } from './sessionAudit.service';
import { ACCESS_TOKEN_TTL_SECONDS } from './token.service';
import type { AuthUser } from './types';
import { readAuthOtpSettings } from './authSettings.service';
import {
  assertLoginMethodAllowed,
  resolveUserByIdentifier,
  type ResolvedLoginUser,
} from './loginIdentifier.service';
import { completeLoginSession } from './loginSession.service';
import {
  consumeLinkChallenge,
  createOtpChallenge,
  findOtpChallengeUserId,
  takeChallengeAttempt,
  verifyOtpChallenge,
} from './otp.service';
import { isSecondFactorOn, useSecondFactorCode } from './totp.service';
import { assertEmailVerifiedForLogin } from './verification.service';

/** Longest e-mail address there is (RFC 5321), so no real identifier is longer. */
const IDENTIFIER_MAX_LENGTH = 254;
const PASSWORD_INPUT_MAX_LENGTH = 1024;
const OTP_CODE_MAX_LENGTH = 64;

const attachSessionContext = async (userId: number, roles: string[]) => {
  const [{ clientContext }] = await Promise.all([
    resolveAndCacheSessionContext(userId, roles),
    setCachedUserRoles(userId, roles),
  ]);
  return clientContext;
};

const refuseThrottled = async (
  audit: AuthAuditContext,
  throttle: LoginThrottleDecision,
  who: { email?: string; userId?: number },
): Promise<never> => {
  await logAuthEvent(audit, 'LOGIN_RATE_LIMITED', {
    ...who,
    success: false,
    reason: 'Too many failed attempts',
    metadata: { retryAfterSeconds: throttle.retryAfterSeconds },
  });
  throw new HttpError(429, 'Too many failed login attempts. Please retry later.', {
    errorKey: 'auth.public.tooManyLoginAttempts',
    retryAfterSeconds: throttle.retryAfterSeconds,
  });
};

/** Called only after the right password or code, so a stranger never learns that an account is locked. */
const refuseLocked = async (audit: AuthAuditContext, user: { id: number; email: string }): Promise<never> => {
  await logAuthEvent(audit, 'LOGIN_BLOCKED', {
    email: user.email,
    userId: user.id,
    success: false,
    reason: 'Account locked',
  });
  throw new HttpError(403, 'Account is locked. Contact an administrator.', {
    errorKey: 'auth.public.accountLocked',
  });
};

/** Brings an older hash to the current cost while the password is at hand. The sign-in does not wait for it. */
const rehashInBackground = (user: ResolvedLoginUser, password: string): void => {
  if (!needsPasswordRehash(user.password_hash)) return;
  void hashPassword(password)
    .then((hash) => replacePasswordHashOfSamePassword(user.id, user.password_hash, hash))
    .catch((error: unknown) => {
      // For example an old password over 72 bytes: it keeps its hash until the user changes it.
      logger.debug('AuthLogin', 'Password hash was not renewed.', {
        userId: user.id,
        reason: error instanceof Error ? error.name : 'unknown',
      });
    });
};

export const login = async (input: {
  identifier?: string;
  email?: string;
  password: string;
  otpCode?: string;
  challengeId?: number;
  /** From the cookie the first step set; needed for the code of an authenticator app. */
  challengeSecret?: string;
  ip: string;
  audit: AuthAuditContext;
}) => {

  const rawIdentifier = String(input.identifier || input.email || '').trim();
  const password = String(input.password || '');
  const otpCode = String(input.otpCode || '');

  // #327 R3 — refused before any lookup, hashing or logging.
  if (
    rawIdentifier.length > IDENTIFIER_MAX_LENGTH
    || password.length > PASSWORD_INPUT_MAX_LENGTH
    || otpCode.length > OTP_CODE_MAX_LENGTH
  ) {
    throw new HttpError(400, 'Identifier or password is too long.', {
      errorKey: 'auth.public.invalidCredentials',
    });
  }

  if (input.challengeId && otpCode) {
    const secondFactorUserId = await findOtpChallengeUserId(Number(input.challengeId), 'SECOND_FACTOR');
    if (secondFactorUserId !== undefined) {
      return verifySecondFactor({
        challengeId: Number(input.challengeId),
        challengeSecret: input.challengeSecret ?? '',
        userId: secondFactorUserId,
        code: otpCode,
        ip: input.ip,
        audit: input.audit,
      });
    }
  }

  assertLoginMethodAllowed();

  if (input.challengeId && otpCode) {
    return verifyLoginOtp({
      challengeId: Number(input.challengeId),
      otpCode,
      ip: input.ip,
      audit: input.audit,
    });
  }

  if (!rawIdentifier || !password) {
    throw new HttpError(400, 'Identifier and password are required.', {
      errorKey: 'auth.public.identifierAndPasswordRequired',
    });
  }

  const { user } = await resolveUserByIdentifier(rawIdentifier);
  const auditEmail = user?.email || rawIdentifier.toLowerCase();
  const attempt: LoginAttempt = {
    subject: user ? { userId: user.id } : { identifier: rawIdentifier },
    ip: input.ip,
  };

  const outcome = await runLoginAttempt(attempt, async () => {
    const matches = await comparePasswordOrDummy(password, user?.password_hash);
    if (!matches) await registerLoginFailure(attempt);
    return matches;
  });
  if ('throttle' in outcome) {
    return refuseThrottled(input.audit, outcome.throttle, { email: auditEmail, userId: user?.id });
  }

  if (!user || !outcome.result) {
    await logAuthEvent(input.audit, 'LOGIN_FAILED', {
      email: auditEmail,
      userId: user?.id,
      success: false,
      reason: 'Invalid credentials',
    });
    throw new HttpError(401, 'Invalid credentials.', {
      errorKey: 'auth.public.invalidCredentials',
    });
  }

  if (user.locked) {
    return refuseLocked(input.audit, user);
  }

  rehashInBackground(user, password);

  await assertEmailVerifiedForLogin({
    userId: user.id,
    email: user.email,
    emailVerifiedAt: user.email_verified_at,
    audit: input.audit,
  });

  const otpSettings = readAuthOtpSettings();
  // An authenticator app takes the place of the mailed code.
  if (otpSettings.enabled && otpSettings.channelEmail && user.email && !(await isSecondFactorOn(user.id))) {
    const sending = await reserveOtpSend(user.id);
    if (sending.blocked) {
      return refuseThrottled(input.audit, sending, { email: user.email, userId: user.id });
    }

    const { challengeId, secret } = await createOtpChallenge({
      userId: user.id,
      purpose: 'LOGIN',
      channel: 'EMAIL',
      target: user.email,
      expirySeconds: otpSettings.expirySeconds,
    });

    await sendEmail({
      to: user.email,
      subject: 'Your login verification code',
      text: `Your AppEndO login code is ${secret}. It expires in ${Math.ceil(otpSettings.expirySeconds / 60)} minutes.`,
    });

    await logAuthEvent(input.audit, 'OTP_SENT', {
      userId: user.id,
      email: user.email,
      success: true,
      metadata: { purpose: 'LOGIN', challengeId },
    });

    // The failures are forgotten only after the code, or wrong codes could be tried without end.
    return {
      body: {
        success: true as const,
        requiresOtp: true as const,
        challengeId,
        message: 'Enter the verification code sent to your email.',
        maskedTarget: maskEmail(user.email),
      },
    };
  }

  const result = await completeLoginSession({ user, audit: input.audit });
  if ('cookies' in result) await clearLoginFailures(attempt);
  return result;
};

/** Wrong codes one challenge takes. The account's own count goes on over all challenges. */
const SECOND_FACTOR_MAX_ATTEMPTS = 5;

const verifySecondFactor = async (input: {
  challengeId: number;
  challengeSecret: string;
  userId: number;
  code: string;
  ip: string;
  audit: AuthAuditContext;
}) => {
  const { challengeId, userId, audit } = input;
  const attempt: LoginAttempt = { subject: { userId }, ip: input.ip };
  const metadata = { purpose: 'SECOND_FACTOR', challengeId };

  const outcome = await runLoginAttempt(attempt, async () => {
    const challenge = await takeChallengeAttempt({
      challengeId,
      purpose: 'SECOND_FACTOR',
      secret: input.challengeSecret,
      maxAttempts: SECOND_FACTOR_MAX_ATTEMPTS,
    });
    const usedCode = await useSecondFactorCode(userId, input.code);
    if (!usedCode) {
      await registerLoginFailure(attempt);
      return null;
    }
    await consumeLinkChallenge(challenge);
    return usedCode;
  });
  if ('throttle' in outcome) {
    return refuseThrottled(audit, outcome.throttle, { userId });
  }
  if (!outcome.result) {
    await logAuthEvent(audit, 'OTP_FAILED', { userId, success: false, reason: 'Wrong second factor code', metadata });
    throw new HttpError(400, 'The code is wrong or was used already.', {
      errorKey: 'auth.public.wrongSecondFactorCode',
    });
  }

  const user = await findAuthUserRecordById(userId);
  if (!user) {
    throw new HttpError(401, 'Invalid credentials.', { errorKey: 'auth.public.invalidCredentials' });
  }
  if (user.locked) {
    return refuseLocked(audit, user);
  }
  await clearLoginFailures(attempt);
  await logAuthEvent(audit, 'OTP_VERIFIED', {
    userId, email: user.email, success: true, metadata: { ...metadata, with: outcome.result },
  });
  return completeLoginSession({
    user,
    audit,
    auditMetadata: { secondFactor: outcome.result },
    secondFactorChecked: true,
  });
};

const verifyLoginOtp = async (input: {
  challengeId: number;
  otpCode: string;
  ip: string;
  audit: AuthAuditContext;
}) => {
  const { challengeId, audit } = input;
  const challengeUserId = await findOtpChallengeUserId(challengeId, 'LOGIN');
  const attempt: LoginAttempt = {
    subject: challengeUserId !== undefined ? { userId: challengeUserId } : { identifier: 'unknown-challenge' },
    ip: input.ip,
  };

  const outcome = await runLoginAttempt(attempt, async () => {
    try {
      return await verifyOtpChallenge({
        challengeId,
        purpose: 'LOGIN',
        secret: input.otpCode,
        maxAttempts: readAuthOtpSettings().maxAttempts,
      });
    } catch (error) {
      if (error instanceof HttpError) {
        await registerLoginFailure(attempt);
        await logAuthEvent(audit, 'OTP_FAILED', {
          userId: challengeUserId,
          success: false,
          reason: 'Invalid verification code',
          metadata: { purpose: 'LOGIN', challengeId },
        });
      }
      throw error;
    }
  });
  if ('throttle' in outcome) {
    return refuseThrottled(audit, outcome.throttle, { userId: challengeUserId });
  }

  const user = await findAuthUserRecordById(outcome.result.userId);
  if (!user) {
    throw new HttpError(401, 'Invalid credentials.', { errorKey: 'auth.public.invalidCredentials' });
  }
  if (user.locked) {
    return refuseLocked(audit, user);
  }

  await clearLoginFailures(attempt);
  await logAuthEvent(audit, 'OTP_VERIFIED', {
    userId: user.id,
    email: user.email,
    success: true,
    metadata: { purpose: 'LOGIN', challengeId },
  });

  return completeLoginSession({
    user,
    audit,
    auditMetadata: { otpChallengeId: challengeId },
  });
};

const maskEmail = (email: string): string => {

  const [local, domain] = email.split('@');

  if (!local || !domain) {

    return email;

  }

  const visible = local.slice(0, Math.min(2, local.length));

  return `${visible}***@${domain}`;

};

export const loginAs = async (input: {
  targetUserId: number;
  actorUserId?: number;
  actorEmail?: string;
  actorRole?: string;
  actorRoles?: string[];
  audit: AuthAuditContext;
  /** Staff-only member portal preview — do not block on missing USER required attributes. */
  bypassRequiredAttributesCheck?: boolean;
}) => {
  const {
    targetUserId,
    actorUserId,
    actorEmail,
    actorRole,
    actorRoles,
    audit,
    bypassRequiredAttributesCheck,
  } = input;
  const normalizedActorRoles = new Set((actorRoles ?? []).map((role) => String(role).toUpperCase()));
  if (actorRole?.trim()) {
    normalizedActorRoles.add(String(actorRole).toUpperCase());
  }
  if (!Number.isFinite(targetUserId) || targetUserId <= 0) {
    throw new HttpError(400, 'Invalid target user id.');
  }
  if (!actorUserId) {
    throw new HttpError(401, 'Unauthorized.');
  }
  // Inside a login-as session the real actor would be lost at the next step.
  if (audit.actorUserId !== undefined) {
    throw new HttpError(403, 'Leave the current login-as session first.');
  }
  const targetUser = await findAuthUserById(targetUserId);
  if (!targetUser) {
    throw new HttpError(404, 'Target user not found.');
  }
  // Route access is the delegable `fn-auth-loginas` permission. It never reaches a stronger account.
  assertMayManageUser(
    { userId: actorUserId, roles: [...normalizedActorRoles] },
    { id: targetUser.id, roles: targetUser.roles?.length ? targetUser.roles : [targetUser.role] },
  );
  if (targetUser.locked) {
    throw new HttpError(403, 'Account is locked. Contact an administrator.', {
      errorKey: 'auth.public.accountLocked',
    });
  }

  const sessionUser: AuthUser = {
    id: targetUser.id,
    email: targetUser.email,
    role: targetUser.role,
    roles: targetUser.roles,
  };
  if (!bypassRequiredAttributesCheck) {
    const { assertRequiredAttributesOrThrow } = await import('./loginSession.service');
    await assertRequiredAttributesOrThrow({
      userId: sessionUser.id,
      roles: sessionUser.roles,
      email: sessionUser.email,
      audit,
      auditEvent: 'LOGIN_BLOCKED',
    });
  }
  const actor = {
    userId: actorUserId,
    sessionEndsAt: Math.floor(Date.now() / 1000) + LOGIN_AS_SESSION_TTL_SECONDS,
  };
  const cookies = await issueSessionTokens(audit, sessionUser, {
    loginAs: true,
    actorUserId,
    actorEmail,
  }, actor);
  await logAuthEvent(audit, 'LOGIN_AS', {
    userId: sessionUser.id,
    email: sessionUser.email,
    success: true,
    metadata: {
      actorUserId,
      actorEmail,
      targetUserId: sessionUser.id,
      sessionTtlSeconds: LOGIN_AS_SESSION_TTL_SECONDS,
    },
  });
  const clientContext = await attachSessionContext(sessionUser.id, sessionUser.roles);
  return {
    cookies,
    body: {
      success: true as const,
      tokenType: 'Bearer' as const,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: sessionUser.id,
        email: sessionUser.email,
        role: sessionUser.role,
        roles: sessionUser.roles,
      },
      clientContext,
    },
  };
};

export const changePassword = async (input: {
  userId: number;
  email?: string;
  currentPassword: string;
  newPassword: string;
  audit: AuthAuditContext;
}) => {
  const { userId, email, currentPassword, newPassword, audit } = input;
  if (!currentPassword || !newPassword) {
    throw new HttpError(400, 'currentPassword and newPassword are required.');
  }
  const account = await findUserIdEmailUsername(userId);
  if (!account) {
    throw new HttpError(404, 'User not found.');
  }
  assertPasswordPolicy(newPassword, {
    roles: await getUserRolesForRequest(userId),
    username: account.username,
    email: account.email,
  });
  await assertOwnPassword({
    userId,
    email,
    password: currentPassword,
    audit,
    event: 'CHANGE_PASSWORD',
    mismatchMessage: 'Current password is incorrect.',
  });
  const newHash = await hashPassword(String(newPassword));
  // #437 — the user chose this password, which clears a forced change.
  await updateUserPasswordHash(newHash, userId, false);
  notifyAccountChange(userId, 'password-changed');
  await logAuthEvent(audit, 'CHANGE_PASSWORD', {
    userId,
    email,
    success: true,
  });
  return {
    clearCookies: true,
    body: {
      success: true as const,
      message: 'Password changed successfully. Please login again.',
    },
  };
};

export const deleteMyAccount = async (input: {
  userId: number;
  email?: string;
  password: string;
  audit: AuthAuditContext;
}) => {
  const { userId, email, password, audit } = input;
  if (!password) {
    throw new HttpError(400, 'password is required.');
  }
  const { installedServerVerticals } = await import('../../verticals/installedServerVerticals');
  for (const vertical of installedServerVerticals) {
    const refusal = await vertical.beforeSelfDeleteAccount?.({ userId });
    if (refusal) {
      throw new HttpError(403, refusal.message, { errorKey: refusal.errorKey });
    }
  }
  const builtinUser = await findUserIdBuiltin(userId);
  if (!builtinUser) {
    throw new HttpError(404, 'User not found.');
  }
  if (builtinUser.is_builtin) {
    throw new HttpError(400, 'Built-in accounts cannot be deleted.');
  }
  const roles = await getUserRolesForRequest(userId);
  if (roles.some((role) => (NON_SELF_DELETABLE_ROLES as readonly string[]).includes(role))) {
    throw new HttpError(400, 'Accounts with ADMIN or DEVELOPER roles cannot be deleted.');
  }
  await assertOwnPassword({
    userId,
    email,
    password,
    audit,
    event: 'DELETE_ACCOUNT',
    mismatchMessage: 'Password is incorrect.',
  });
  await revokeUserRefreshTokens(userId);
  const { deleteUserWithData } = await import('../users/deleteUserData.service');
  await deleteUserWithData(userId);
  await logAuthEvent(audit, 'DELETE_ACCOUNT', {
    // The user is gone, so the log cannot point at them.
    metadata: { deletedUserId: userId },
    email,
    success: true,
  });
  return {
    clearCookies: true,
    body: {
      success: true as const,
      message: 'Your account and all associated data have been permanently deleted.',
    },
  };
};

export const getCurrentUser = async (userId: number, fallbackRole?: string) => {
  // Profile is display-only; roles + session context use CacheManager (TTL / invalidation).
  // Required attributes are enforced at login / login-as — not on every /me restore.
  const [profile, roles] = await Promise.all([
    getCurrentUserProfile(userId),
    getUserRolesForRequest(userId, fallbackRole),
  ]);
  if (!profile) {
    throw new HttpError(404, 'User not found.');
  }
  const role = roles[0] || fallbackRole || '';
  // Always rebuild on /me so shell identity (name/avatar) cannot stick on a stale cache after profile edits.
  const { clientContext } = await resolveAndCacheSessionContext(userId, roles);
  return {
    body: {
      success: true as const,
      user: { ...profile, role, roles },
      clientContext,
    },
  };
};

export { readAuthPublicConfig } from './authSettings.service';
