import { findAuthUserById } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { assertOwnPassword } from './ownPassword.service';
import { renewSessionAfterReauth } from './refreshToken.service';
import { logAuthEvent } from './sessionAudit.service';
import { ACCESS_TOKEN_TTL_SECONDS } from './token.service';
import { assertOwnSecondFactor, isSecondFactorOn } from './totp.service';

/**
 * #327 M2 — the signed-in person proves again who they are, before a sensitive action.
 *
 * With a second factor the code is asked, not the password: a password can be known to someone else. Without
 * one, the password. Whoever signs in only through an identity provider and has no password they know signs in
 * there again (`/api/auth/oauth/:id/start?reauth=1`), which is a new sign-in with a new `auth_time`.
 */
export const reauthenticate = async (input: {
  userId: number;
  email?: string;
  password: string;
  code: string;
  refreshToken?: string;
  audit: AuthAuditContext;
}) => {
  const { userId, email, audit } = input;
  if (await isSecondFactorOn(userId)) {
    await assertOwnSecondFactor({ userId, email, audit, code: input.code, event: 'REAUTH' });
  } else {
    await assertOwnPassword({
      userId, email, password: input.password, audit, event: 'REAUTH', mismatchMessage: 'Password is incorrect.',
    });
  }

  const user = await findAuthUserById(userId);
  if (!user || user.locked) throw new HttpError(401, 'Unauthorized.', { clearCookies: true });
  const cookies = await renewSessionAfterReauth({
    id: user.id,
    email: user.email,
    role: user.role,
    roles: user.roles,
    mustChangePassword: user.must_change_password,
  }, input.refreshToken, audit);
  await logAuthEvent(audit, 'REAUTH', { userId, email: user.email, success: true });
  return { cookies, body: { success: true as const, expiresIn: ACCESS_TOKEN_TTL_SECONDS } };
};
