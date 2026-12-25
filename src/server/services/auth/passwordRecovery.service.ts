import { hashPassword } from '../../utils/bcryptAsync';
import { findAuthUserByEmail, findAuthUserById, updateUserPasswordHash } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { buildAppLink, sendEmail } from '../email/email.service';
import { readAuthOtpSettings } from './authSettings.service';
import { notifyAccountChange } from './accountChangeNotice.service';
import { runInBackground } from './authBackground';
import { reserveOtpSend } from './loginAttempt.service';
import { consumeLinkChallenge, createOtpChallenge, findLinkChallenge } from './otp.service';
import { assertPasswordPolicy } from './passwordPolicy';
import { logAuthEvent } from './sessionAudit.service';

export const requestPasswordReset = async (input: {
  email: string;
  audit: AuthAuditContext;
}) => {
  const email = input.email.trim().toLowerCase();
  if (!email) {
    throw new HttpError(400, 'Email is required.');
  }

  // In the background: neither the answer nor its time tells whether the account exists.
  runInBackground('Password reset mail', async () => {
    const user = await findAuthUserByEmail(email);
    if (!user || (await reserveOtpSend(user.id)).blocked) {
      await logAuthEvent(input.audit, 'FORGOT_PASSWORD', {
        userId: user?.id,
        email,
        success: !user,
        reason: user ? 'Too many messages' : 'No matching account',
      });
      return;
    }

    const { challengeId, secret } = await createOtpChallenge({
      userId: user.id,
      purpose: 'RESET_PASSWORD',
      channel: 'EMAIL',
      target: email,
      expirySeconds: readAuthOtpSettings().expirySeconds,
    });
    const resetUrl = buildAppLink(`/reset-password?token=${encodeURIComponent(secret)}&challenge=${challengeId}`);
    await sendEmail({
      to: email,
      subject: 'Reset your password',
      text: `Reset your AppEndO password by opening this link:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    });
    await logAuthEvent(input.audit, 'FORGOT_PASSWORD', {
      userId: user.id,
      email,
      success: true,
      metadata: { challengeId },
    });
  });

  return {
    body: {
      success: true as const,
      message: 'If an account exists for this email, password reset instructions have been sent.',
    },
  };
};

export const resetPasswordWithToken = async (input: {
  token: string;
  challengeId?: number;
  newPassword: string;
  audit: AuthAuditContext;
}) => {
  const newPassword = String(input.newPassword || '');
  const verified = await findLinkChallenge({ purposes: ['RESET_PASSWORD'], secret: input.token });
  const user = await findAuthUserById(verified.userId);
  // A link sent to an address the user no longer has is worth nothing.
  if (!user || user.email?.toLowerCase() !== verified.target.toLowerCase()) {
    throw new HttpError(400, 'Invalid or expired token.');
  }
  assertPasswordPolicy(newPassword, { roles: user.roles, username: user.username, email: user.email });

  const hash = await hashPassword(newPassword);
  await consumeLinkChallenge(verified);
  // #437 — the user chose this password, which clears a forced change.
  await updateUserPasswordHash(hash, verified.userId, false);
  notifyAccountChange(verified.userId, 'password-changed');

  await logAuthEvent(input.audit, 'RESET_PASSWORD', {
    userId: verified.userId,
    email: verified.target,
    success: true,
  });

  return {
    body: {
      success: true as const,
      message: 'Password reset successfully. You can sign in with your new password.',
    },
  };
};
