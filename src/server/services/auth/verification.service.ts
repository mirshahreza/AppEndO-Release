import { findAuthUserByEmail, findUserIdEmailUsername, updateUserEmail, updateUserEmailVerifiedAt } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { buildAppLink, sendEmail } from '../email/email.service';
import { notifyAccountChange } from './accountChangeNotice.service';
import { readAuthOtpSettings, readAuthVerificationSettings } from './authSettings.service';
import { reserveOtpSend } from './loginAttempt.service';
import { consumeLinkChallenge, createOtpChallenge, findLinkChallenge, type LinkChallenge } from './otp.service';
import { logAuthEvent } from './sessionAudit.service';

export const sendVerificationEmail = async (input: {
  userId: number;
  email: string;
  audit: AuthAuditContext;
}) => {
  // Over the cap nothing is sent, and the caller's answer stays the same.
  if ((await reserveOtpSend(input.userId)).blocked) return;
  const otpSettings = readAuthOtpSettings();
  const { challengeId, secret } = await createOtpChallenge({
    userId: input.userId,
    purpose: 'VERIFY_EMAIL',
    channel: 'EMAIL',
    target: input.email,
    expirySeconds: otpSettings.expirySeconds,
  });

  const verifyUrl = buildAppLink(`/verify-email?token=${encodeURIComponent(secret)}&challenge=${challengeId}`);
  await sendEmail({
    to: input.email,
    subject: 'Verify your email address',
    text: `Verify your AppEndO account by opening this link:\n\n${verifyUrl}\n\nThis link expires soon.`,
  });

  await logAuthEvent(input.audit, 'OTP_SENT', {
    userId: input.userId,
    email: input.email,
    success: true,
    metadata: { purpose: 'VERIFY_EMAIL', challengeId },
  });
};

/**
 * #327 L7 — asks the owner of the new address to confirm it. The account keeps its address until then, and
 * the old address is told, so a stolen session cannot take the account over quietly.
 */
export const requestEmailChange = async (input: {
  userId: number;
  newEmail: string;
  audit: AuthAuditContext;
}): Promise<void> => {
  const account = await findUserIdEmailUsername(input.userId);
  if (!account) {
    throw new HttpError(404, 'User not found.');
  }
  if ((await reserveOtpSend(input.userId)).blocked) {
    throw new HttpError(429, 'Too many messages were sent. Please retry later.', {
      errorKey: 'auth.public.tooManyLoginAttempts',
    });
  }

  // A taken address gets the same answer: this must not tell who has an account.
  if (!(await findAuthUserByEmail(input.newEmail))) {
    const { challengeId, secret } = await createOtpChallenge({
      userId: input.userId,
      purpose: 'CHANGE_EMAIL',
      channel: 'EMAIL',
      target: input.newEmail,
      expirySeconds: readAuthOtpSettings().expirySeconds,
    });
    const confirmUrl = buildAppLink(`/verify-email?token=${encodeURIComponent(secret)}&challenge=${challengeId}`);
    await sendEmail({
      to: input.newEmail,
      subject: 'Confirm your new email address',
      text: `Confirm this address for your AppEndO account by opening this link:\n\n${confirmUrl}\n\nIf you did not ask for this, you can ignore this email.`,
    });
  }
  if (account.email) {
    await sendEmail({
      to: account.email,
      subject: 'A change of your email address was requested',
      text: 'Someone signed in to your AppEndO account asked to change its email address. If it was not you, change your password now and tell your administrator.',
    });
  }
  await logAuthEvent(input.audit, 'CHANGE_EMAIL', {
    userId: input.userId,
    email: account.email ?? undefined,
    success: true,
    metadata: { step: 'requested', newEmail: input.newEmail },
  });
};

const confirmEmailChange = async (challenge: LinkChallenge, audit: AuthAuditContext) => {
  const account = await findUserIdEmailUsername(challenge.userId);
  if (!account || (await findAuthUserByEmail(challenge.target))) {
    throw new HttpError(400, 'Invalid or expired token.');
  }
  await consumeLinkChallenge(challenge);
  await updateUserEmail(challenge.target, challenge.userId, challenge.userId);
  await updateUserEmailVerifiedAt(challenge.userId, challenge.target);
  await logAuthEvent(audit, 'CHANGE_EMAIL', {
    userId: challenge.userId,
    email: challenge.target,
    success: true,
    metadata: { step: 'confirmed', oldEmail: account.email },
  });
  notifyAccountChange(challenge.userId, 'email-changed', { formerEmail: account.email });
  return {
    body: {
      success: true as const,
      message: 'Email address changed successfully.',
    },
  };
};

export const verifyEmailToken = async (input: {
  token: string;
  challengeId?: number;
  audit: AuthAuditContext;
}) => {
  const verified = await findLinkChallenge({ purposes: ['VERIFY_EMAIL', 'CHANGE_EMAIL'], secret: input.token });
  if (verified.purpose === 'CHANGE_EMAIL') {
    return confirmEmailChange(verified, input.audit);
  }
  if (!readAuthVerificationSettings().emailVerifyEnabled) {
    throw new HttpError(400, 'Email verification is disabled.');
  }

  await consumeLinkChallenge(verified);
  if (!(await updateUserEmailVerifiedAt(verified.userId, verified.target))) {
    throw new HttpError(400, 'Invalid or expired token.');
  }

  await logAuthEvent(input.audit, 'EMAIL_VERIFIED', {
    userId: verified.userId,
    email: verified.target,
    success: true,
  });

  return {
    body: {
      success: true as const,
      message: 'Email verified successfully. You can sign in now.',
    },
  };
};

export const assertEmailVerifiedForLogin = async (input: {
  userId: number;
  email: string;
  emailVerifiedAt: Date | string | null;
  audit: AuthAuditContext;
}) => {
  const verification = readAuthVerificationSettings();
  if (!verification.emailVerifyRequired) {
    return;
  }

  if (input.emailVerifiedAt) {
    return;
  }

  await logAuthEvent(input.audit, 'LOGIN_BLOCKED', {
    userId: input.userId,
    email: input.email,
    success: false,
    reason: 'Email not verified',
  });

  throw new HttpError(403, 'Verify your email address before signing in.', {
    code: 'EMAIL_NOT_VERIFIED',
    errorKey: 'auth.public.emailNotVerified',
  });
};