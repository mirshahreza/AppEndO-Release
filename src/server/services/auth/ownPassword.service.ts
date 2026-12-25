import { findUserPasswordHash } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { comparePassword } from '../../utils/bcryptAsync';
import { registerLoginFailure, runLoginAttempt } from './loginAttempt.service';
import { logAuthEvent } from './sessionAudit.service';
import type { AuthAuditEvent } from './types';

/**
 * Asks a signed-in user for their password again before a sensitive change (#327). It counts as a sign-in
 * attempt, so an open or stolen session gives no unlimited way to guess the password.
 */
export const assertOwnPassword = async (input: {
  userId: number;
  email?: string;
  password: string;
  audit: AuthAuditContext;
  event: AuthAuditEvent;
  mismatchMessage: string;
}): Promise<void> => {
  const { userId, email, password, audit, event, mismatchMessage } = input;
  const user = await findUserPasswordHash(userId);
  if (!user) {
    throw new HttpError(404, 'User not found.');
  }

  const attempt = { subject: { userId }, ip: audit.ipAddress || 'unknown' };
  const outcome = await runLoginAttempt(attempt, async () => {
    const matches = await comparePassword(password, user.password_hash);
    if (!matches) await registerLoginFailure(attempt);
    return matches;
  });
  if ('throttle' in outcome) {
    throw new HttpError(429, 'Too many failed attempts. Please retry later.', {
      errorKey: 'auth.public.tooManyLoginAttempts',
      retryAfterSeconds: outcome.throttle.retryAfterSeconds,
    });
  }
  if (!outcome.result) {
    await logAuthEvent(audit, event, { userId, email, success: false, reason: 'Current password mismatch' });
    // Not 401: the client answers that with a session refresh and a second try, which would count twice.
    throw new HttpError(400, mismatchMessage, { errorKey: 'auth.public.wrongPassword' });
  }
};
