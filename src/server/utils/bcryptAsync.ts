import bcrypt from 'bcryptjs';
import { promisify } from 'node:util';
import { HttpError } from '../errors/HttpError';

export const BCRYPT_COST = 12;

/** bcrypt reads only the first 72 bytes and drops the rest without a word. */
export const PASSWORD_MAX_BYTES = 72;

const hashImpl = promisify(bcrypt.hash) as (password: string, rounds: number) => Promise<string>;
const compareImpl = promisify(bcrypt.compare) as (password: string, hash: string) => Promise<boolean>;

export const assertPasswordFitsBcrypt = (password: string): void => {
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    throw new HttpError(400, `Password must be at most ${PASSWORD_MAX_BYTES} bytes long.`, {
      code: 'PASSWORD_TOO_LONG',
      errorKey: 'auth.public.passwordPolicy.tooLong',
    });
  }
};

export const hashPassword = async (password: string): Promise<string> => {
  assertPasswordFitsBcrypt(password);
  return hashImpl(password, BCRYPT_COST);
};

export const comparePassword = (password: string, hash: string): Promise<boolean> => compareImpl(password, hash);

const costOf = (hash: string | null | undefined): number | null => {
  const match = /^\$2[abxy]?\$(\d{2})\$.{53}$/.exec(hash ?? '');
  return match ? Number(match[1]) : null;
};

export const needsPasswordRehash = (hash: string): boolean => (costOf(hash) ?? 0) < BCRYPT_COST;

/** A well-formed hash of nothing: comparing with it costs the same as a real one and never matches. */
const emptyHash = (cost: number): string => `$2b$${String(cost).padStart(2, '0')}$${'.'.repeat(53)}`;

/**
 * Compares a sign-in password in the same time whether or not the account exists (#327, L8).
 * A miss against an older, cheaper hash is topped up: 2^c + (2^c + … + 2^11) = 2^12.
 */
export const comparePasswordOrDummy = async (password: string, hash: string | null | undefined): Promise<boolean> => {
  const cost = costOf(hash);
  if (cost === null) {
    await compareImpl(password, emptyHash(BCRYPT_COST));
    return false;
  }
  if (await compareImpl(password, hash as string)) return true;
  for (let step = cost; step < BCRYPT_COST; step += 1) await compareImpl(password, emptyHash(step));
  return false;
};
