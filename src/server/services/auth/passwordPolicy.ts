import { HttpError } from '../../errors/HttpError';
import { assertPasswordFitsBcrypt } from '../../utils/bcryptAsync';
import { isPasswordLongEnough, passwordMinLengthFor } from '../../../shared/api/contracts/auth/passwordPolicy';
import { isCommonPassword } from './commonPasswords';

/**
 * #327 L9 — the one rule for a new password, called wherever one is set. Length and a list of common
 * passwords, no "one capital and one digit" rule and no expiry (NIST SP 800-63B-4).
 * It is never applied to a password that is already in use.
 */
export const assertPasswordPolicy = (
  password: string,
  context: { roles: readonly string[]; username?: string | null; email?: string | null },
): void => {
  const minLength = passwordMinLengthFor(context.roles);
  if (!isPasswordLongEnough(password, minLength)) {
    throw new HttpError(400, `Password must be at least ${minLength} characters.`, {
      code: 'PASSWORD_TOO_SHORT',
      errorKey: 'auth.public.passwordPolicy.tooShort',
      minLength,
    });
  }
  assertPasswordFitsBcrypt(password);

  const value = password.trim().toLowerCase();
  const own = [context.username, context.email, context.email?.split('@')[0]]
    .map((item) => item?.trim().toLowerCase())
    .filter(Boolean);
  if (own.includes(value) || isCommonPassword(password)) {
    throw new HttpError(400, 'This password is too common. Choose another one.', {
      code: 'PASSWORD_TOO_COMMON',
      errorKey: 'auth.public.passwordPolicy.tooCommon',
    });
  }
};
