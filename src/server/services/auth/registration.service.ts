import crypto from 'node:crypto';
import { hashPassword } from '../../utils/bcryptAsync';
import {
  findAuthUserByEmail,
  findUserIdByUsername,
  insertUser,
} from '../../domain/users/userRepository';
import { assignUserRoles, validateRoles } from '../../domain/users/userRoleRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthAuditContext } from '../../types/requestContext';
import { normalizeProfilePayload, hasProfilePayloadValue } from '../../utils/profilePayload';
import { upsertUserProfile } from '../users/userProfile.service';
import {
  readAuthRegistrationSettings,
  readAuthVerificationSettings,
} from './authSettings.service';
import { sendEmail } from '../email/email.service';
import { runInBackground } from './authBackground';
import { reserveOtpSend } from './loginAttempt.service';
import { assertPasswordPolicy } from './passwordPolicy';
import { logAuthEvent } from './sessionAudit.service';
import { sendVerificationEmail } from './verification.service';

const freeUsernameFor = async (email: string): Promise<string> => {
  const base = email.split('@')[0]?.trim() || 'user';
  if (!(await findUserIdByUsername(base))) return base;
  return `${base}-${crypto.randomBytes(4).toString('hex')}`;
};

export const registerUser = async (input: {
  email: string;
  username?: string;
  password: string;
  firstName?: string;
  lastName?: string;
  termsAccepted?: boolean;
  audit: AuthAuditContext;
}) => {
  const registration = readAuthRegistrationSettings();
  if (!registration.enabled) {
    throw new HttpError(403, 'Public registration is disabled.');
  }

  if (registration.requireTerms && !input.termsAccepted) {
    throw new HttpError(400, 'You must accept the terms to register.');
  }

  const email = input.email.trim().toLowerCase();
  const password = String(input.password || '');

  if (!email || !password) {
    throw new HttpError(400, 'Email and password are required.');
  }
  // Only a role configured in Settings → Auth is assigned; none by default.
  const registrationRoles = registration.defaultRole ? [registration.defaultRole] : [];
  const validation = await validateRoles(registrationRoles);
  if (validation.invalid.length > 0) {
    throw new HttpError(500, 'Registration default role is invalid.');
  }

  const chosenUsername = input.username?.trim().toLowerCase() || '';
  assertPasswordPolicy(password, { roles: registrationRoles, username: chosenUsername || null, email });
  // Asked before the email, so this answer is the same whether or not the email has an account.
  if (chosenUsername && await findUserIdByUsername(chosenUsername)) {
    throw new HttpError(409, 'This username is already taken.');
  }

  const verification = readAuthVerificationSettings();
  const answer = {
    body: {
      success: true as const,
      message: verification.emailVerifyEnabled
        ? 'Account created. Check your email to verify your address before signing in.'
        : 'Account created successfully. You can sign in now.',
      requiresEmailVerification: verification.emailVerifyEnabled,
    },
  };

  // Hashed on both paths: the time must not tell either.
  const hash = await hashPassword(password);
  const existing = await findAuthUserByEmail(email);
  if (existing) {
    await logAuthEvent(input.audit, 'REGISTER_FAILED', {
      email,
      success: false,
      reason: 'Email already registered',
    });
    runInBackground('Registration notice', async () => {
      if ((await reserveOtpSend(existing.id)).blocked) return;
      await sendEmail({
        to: email,
        subject: 'You already have an account',
        text: 'Someone tried to register with your email address, but you already have an AppEndO account. Sign in, or reset your password if you forgot it. If it was not you, you can ignore this email.',
      });
    });
    return answer;
  }

  const resolvedUsername = chosenUsername || await freeUsernameFor(email);
  await insertUser(resolvedUsername, email, hash, null);
  const insertedUser = await findUserIdByUsername(resolvedUsername);
  const userId = Number(insertedUser?.id || 0);
  if (!userId) {
    throw new HttpError(500, 'Failed to create account.');
  }

  if (registrationRoles.length > 0) {
    await assignUserRoles(userId, registrationRoles);
  }

  const firstName = input.firstName?.trim();
  const lastName = input.lastName?.trim();
  const profile = normalizeProfilePayload({ firstname: firstName || null, lastname: lastName || null });
  if (hasProfilePayloadValue(profile)) {
    await upsertUserProfile(userId, profile, null, { useNullFallbackForImages: true });
  }

  if (verification.emailVerifyEnabled) {
    runInBackground('Verification mail', () => sendVerificationEmail({ userId, email, audit: input.audit }));
  }

  await logAuthEvent(input.audit, 'REGISTER_SUCCESS', {
    userId,
    email,
    success: true,
    metadata: { defaultRole: registration.defaultRole || null },
  });

  return answer;
};

export const resendVerificationEmail = async (input: {
  email: string;
  audit: AuthAuditContext;
}) => {
  const verification = readAuthVerificationSettings();
  if (!verification.emailVerifyEnabled) {
    throw new HttpError(400, 'Email verification is disabled.');
  }

  const email = input.email.trim().toLowerCase();
  // The same answer, at the same speed, for an unknown, a verified and an unverified address.
  runInBackground('Verification mail', async () => {
    const user = await findAuthUserByEmail(email);
    if (user && !user.email_verified_at) {
      await sendVerificationEmail({ userId: user.id, email, audit: input.audit });
    }
  });

  return {
    body: {
      success: true as const,
      message: 'If an account exists for this email, a verification message has been sent.',
    },
  };
};
