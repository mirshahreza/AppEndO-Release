import { PASSWORD_MIN_LENGTH } from '../../shared/api/contracts/auth/passwordPolicy';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const USER_PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;

export const isValidEmail = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return EMAIL_PATTERN.test(trimmed);
};

export const validateMembershipForm = (input: {
  email: string;
  password: string;
}): string | null => {
  const email = input.email.trim();
  const password = input.password;

  if (!email || !password.trim()) {
    return 'users.validation.emailPasswordRequired';
  }
  if (!isValidEmail(email)) {
    return 'users.validation.emailInvalid';
  }
  if (password.length < USER_PASSWORD_MIN_LENGTH) {
    return 'users.validation.passwordMinLength';
  }
  return null;
};
