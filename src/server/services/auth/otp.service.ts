import crypto from 'crypto';
import { HttpError } from '../../errors/HttpError';
import {
  countOtpAttempt,
  deleteActiveOtpChallenges,
  findActiveOtpChallengeByHash,
  findOtpChallengeById,
  insertOtpChallenge,
  markOtpChallengeUsed,
  type OtpPurpose,
} from '../../domain/auth/otpChallengeRepository';

/** `APP`: the authenticator app of the user; nothing is sent. */
type OtpChannel = 'EMAIL' | 'APP';

/** Purposes whose secret is a short code a person types. The others are 256-bit link tokens. */
const NUMERIC_PURPOSES: ReadonlySet<OtpPurpose> = new Set(['LOGIN']);

/** The most wrong codes any setting allows. */
const MAX_ATTEMPTS_CEILING = 10;

const hashSecret = (secret: string): string =>
  crypto.createHash('sha256').update(secret).digest('hex');

const sameHash = (left: string, right: string): boolean => {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const generateNumericCode = (): string => String(crypto.randomInt(100_000, 1_000_000));

const generateLinkToken = (): string => crypto.randomBytes(32).toString('hex');

export const createOtpChallenge = async (input: {
  userId: number;
  purpose: OtpPurpose;
  channel: OtpChannel;
  target: string;
  expirySeconds: number;
  createdBy?: number | null;
}): Promise<{ challengeId: number; secret: string }> => {
  const secret = NUMERIC_PURPOSES.has(input.purpose) ? generateNumericCode() : generateLinkToken();
  const expiresAt = new Date(Date.now() + Math.max(60, input.expirySeconds) * 1000);

  await deleteActiveOtpChallenges(input.userId, input.purpose);

  const row = await insertOtpChallenge({
    userId: input.userId,
    purpose: input.purpose,
    channel: input.channel,
    target: input.target,
    otpHash: hashSecret(secret),
    expiresAt,
    createdBy: input.createdBy ?? null,
  });

  if (!row?.id) {
    throw new HttpError(500, 'Failed to create OTP challenge.');
  }

  return { challengeId: row.id, secret };
};

const invalidCode = (): HttpError => new HttpError(400, 'Invalid or expired verification code.', {
  errorKey: 'auth.public.invalidVerificationCode',
});

/** The user a challenge of this purpose belongs to, or undefined. Tells nothing about the code. */
export const findOtpChallengeUserId = async (
  challengeId: number,
  purpose: OtpPurpose,
): Promise<number | undefined> => {
  if (!Number.isSafeInteger(challengeId) || challengeId <= 0) return undefined;
  const row = await findOtpChallengeById(challengeId);
  return row && row.purpose === purpose ? row.user_id : undefined;
};

export const verifyOtpChallenge = async (input: {
  challengeId: number;
  purpose: OtpPurpose;
  secret: string;
  maxAttempts: number;
}): Promise<{ userId: number; challengeId: number; target: string }> => {
  const { challengeId, purpose } = input;
  if (!Number.isSafeInteger(challengeId) || challengeId <= 0) throw invalidCode();
  const row = await findOtpChallengeById(challengeId);
  if (!row || row.purpose !== purpose || row.used_at || row.expires_at.getTime() <= Date.now()) {
    throw invalidCode();
  }

  // Counted before the comparison, in one UPDATE: parallel guesses cannot pass the cap.
  const cap = Math.max(1, Math.min(MAX_ATTEMPTS_CEILING, Math.floor(input.maxAttempts) || 1));
  if (!(await countOtpAttempt(row.id, cap))) throw invalidCode();

  if (!sameHash(row.otp_hash, hashSecret(String(input.secret)))) throw invalidCode();
  if (!(await markOtpChallengeUsed(row.id))) throw invalidCode();

  return { userId: row.user_id, challengeId: row.id, target: row.target };
};

/**
 * Takes one try from a challenge whose code is checked elsewhere (the authenticator app). `secret` is what the
 * browser that passed the first step holds; without it no try is taken, so a stranger cannot use them up.
 */
export const takeChallengeAttempt = async (input: {
  challengeId: number;
  purpose: OtpPurpose;
  secret: string;
  maxAttempts: number;
}): Promise<LinkChallenge> => {
  const row = await findOtpChallengeById(input.challengeId);
  if (
    !row || row.purpose !== input.purpose || row.used_at || row.expires_at.getTime() <= Date.now()
    || !sameHash(row.otp_hash, hashSecret(input.secret))
    || !(await countOtpAttempt(row.id, input.maxAttempts))
  ) {
    throw invalidCode();
  }
  return { userId: row.user_id, challengeId: row.id, target: row.target };
};

export type LinkChallenge = { userId: number; challengeId: number; target: string };

const invalidToken = (): HttpError => new HttpError(400, 'Invalid or expired token.');

/** Reads a link token without using it up, so a refused password does not spoil the link. */
export const findLinkChallenge = async (input: {
  purposes: readonly OtpPurpose[];
  secret: string;
}): Promise<LinkChallenge & { purpose: OtpPurpose }> => {
  const otpHash = hashSecret(String(input.secret));
  for (const purpose of input.purposes) {
    if (NUMERIC_PURPOSES.has(purpose)) continue;
    const row = await findActiveOtpChallengeByHash(purpose, otpHash);
    if (row && row.expires_at.getTime() > Date.now()) {
      return { purpose, userId: row.user_id, challengeId: row.id, target: row.target };
    }
  }
  throw invalidToken();
};

/** Uses the link up. Only one request can. */
export const consumeLinkChallenge = async (challenge: LinkChallenge): Promise<void> => {
  if (!(await markOtpChallengeUsed(challenge.challengeId))) throw invalidToken();
};
