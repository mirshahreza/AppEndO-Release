import { getLoginProfileSummary } from '../../domain/users/userProfileRepository';
import { updateUserLastLoginAt } from '../../domain/users/userRepository';
import {
  formatMissingRequiredAttributesMessage,
  resolveMissingRequiredAttributes,
  REQUIRED_ATTRIBUTES_MISSING_CODE,
} from '../attributes/requiredAttributes.service';
import { resolveAndCacheSessionContext } from '../attributes/sessionContext.service';
import { setCachedUserRoles } from '../../domain/users/userRolesCache';
import { SECOND_FACTOR_CHALLENGE_TTL_SECONDS } from '../../constants/auth';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { createOtpChallenge } from './otp.service';
import { issueSessionTokens } from './refreshToken.service';
import { logAuthEvent } from './sessionAudit.service';
import { ACCESS_TOKEN_TTL_SECONDS } from './token.service';
import { isSecondFactorOn } from './totp.service';
import type { AuthUser } from './types';
import type { ResolvedLoginUser } from './loginIdentifier.service';

export const assertRequiredAttributesOrThrow = async (input: {
  userId: number;
  roles: string[];
  email?: string;
  audit?: AuthAuditContext;
  auditEvent?: 'LOGIN_BLOCKED';
}) => {
  const missingRequiredAttributes = await resolveMissingRequiredAttributes(input.userId, input.roles);
  if (missingRequiredAttributes.length === 0) {
    return;
  }

  if (input.audit && input.auditEvent) {
    await logAuthEvent(input.audit, input.auditEvent, {
      email: input.email,
      userId: input.userId,
      success: false,
      reason: 'Required attributes missing',
      metadata: {
        code: REQUIRED_ATTRIBUTES_MISSING_CODE,
        missingRequiredAttributes,
      },
    });
  }

  throw new HttpError(403, formatMissingRequiredAttributesMessage(missingRequiredAttributes), {
    code: REQUIRED_ATTRIBUTES_MISSING_CODE,
    missingRequiredAttributes,
  });
};

/** The first step is done. The browser gets `challengeSecret` in a cookie; the code is the second step. */
const askForSecondFactor = async (user: ResolvedLoginUser, audit: AuthAuditContext) => {
  const { challengeId, secret } = await createOtpChallenge({
    userId: user.id,
    purpose: 'SECOND_FACTOR',
    channel: 'APP',
    target: '',
    expirySeconds: SECOND_FACTOR_CHALLENGE_TTL_SECONDS,
  });
  await logAuthEvent(audit, 'OTP_SENT', {
    userId: user.id,
    email: user.email,
    success: true,
    metadata: { purpose: 'SECOND_FACTOR', challengeId },
  });
  return {
    challengeSecret: secret,
    body: {
      success: true as const,
      requiresOtp: true as const,
      secondFactor: true as const,
      challengeId,
      message: 'Enter the code of your authenticator app, or a recovery code.',
    },
  };
};

/**
 * The end of every sign-in. A user with a second factor gets a challenge here, not a session, unless the
 * caller has checked their code (#327, M1). So a new way to sign in cannot leave the second step out.
 */
export const completeLoginSession = async (input: {
  user: ResolvedLoginUser;
  audit: AuthAuditContext;
  auditMetadata?: Record<string, unknown>;
  secondFactorChecked?: boolean;
  /** When the person signed in, if that was before now (told by an identity provider). */
  authTime?: number;
}) => {
  if (!input.secondFactorChecked && await isSecondFactorOn(input.user.id)) {
    return askForSecondFactor(input.user, input.audit);
  }

  const sessionUser: AuthUser = {
    id: input.user.id,
    email: input.user.email,
    role: input.user.role,
    roles: input.user.roles,
    mustChangePassword: input.user.must_change_password,
  };

  await assertRequiredAttributesOrThrow({
    userId: sessionUser.id,
    roles: sessionUser.roles,
    email: sessionUser.email,
    audit: input.audit,
    auditEvent: 'LOGIN_BLOCKED',
  });

  const profile = await getLoginProfileSummary(input.user.id);

  await updateUserLastLoginAt(input.user.id);

  const cookies = await issueSessionTokens(input.audit, sessionUser, input.auditMetadata, undefined, input.authTime);
  const [{ clientContext }] = await Promise.all([
    resolveAndCacheSessionContext(sessionUser.id, sessionUser.roles),
    setCachedUserRoles(sessionUser.id, sessionUser.roles),
  ]);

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
        profile: profile || null,
      },
      mustChangePassword: Boolean(sessionUser.mustChangePassword),
      clientContext,
    },
  };
};
