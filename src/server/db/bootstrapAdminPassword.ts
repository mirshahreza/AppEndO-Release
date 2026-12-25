import { randomBytes } from 'node:crypto';

import { env as appEnv } from '../config/env';
import { hashPassword } from '../utils/bcryptAsync';
import { PASSWORD_MIN_LENGTH, PRIVILEGED_PASSWORD_MIN_LENGTH } from '../../shared/api/contracts/auth/passwordPolicy';
import { getUserModel } from '../domain/users/userSequelizeModels';

/** Development-only seed password (README, setup.ts, e2e). Never used in production (SEC-1-4). */
export const DEV_ADMIN_PASSWORD = 'admin123';

/** Optional override for the seeded `admin` password (12+ characters in production, 8+ in development). */
export const ADMIN_PASSWORD_ENV = 'APPENDO_ADMIN_PASSWORD';

export type BootstrapAdminPasswordSource = 'env' | 'dev-default' | 'generated';

export type BootstrapAdminPassword = {
  password: string;
  source: BootstrapAdminPasswordSource;
};

const passwordFromEnv = (processEnv: NodeJS.ProcessEnv, isProduction: boolean): string | null => {
  const value = processEnv[ADMIN_PASSWORD_ENV]?.trim() ?? '';
  if (!value) return null;
  const minLength = isProduction ? PRIVILEGED_PASSWORD_MIN_LENGTH : PASSWORD_MIN_LENGTH;
  if (value.length >= minLength) return value;
  console.warn(`[AppEndO] ${ADMIN_PASSWORD_ENV} is ignored: it needs at least ${minLength} characters.`);
  return null;
};

const generateAdminPassword = (): string => randomBytes(18).toString('base64url');

/**
 * SEC-1-4 — the bootstrap `admin` password.
 * `APPENDO_ADMIN_PASSWORD` wins when it is long enough (production: 12 characters). Otherwise development keeps the documented
 * dev password, and production gets a random one that the caller must show once.
 */
export function resolveBootstrapAdminPassword(
  processEnv: NodeJS.ProcessEnv = process.env,
  isProduction: boolean = appEnv.isProduction,
): BootstrapAdminPassword {
  const fromEnv = passwordFromEnv(processEnv, isProduction);
  if (fromEnv) return { password: fromEnv, source: 'env' };
  if (isProduction) return { password: generateAdminPassword(), source: 'generated' };
  return { password: DEV_ADMIN_PASSWORD, source: 'dev-default' };
}

/** Prints a generated admin password once. It is never stored in plain text anywhere else. */
export function announceGeneratedAdminPassword(password: string, log: (line: string) => void = console.log): void {
  log('');
  log('================================================================');
  log(' AppEndO admin account created with a one-time random password.');
  log(`   username: admin`);
  log(`   password: ${password}`);
  log(' Save it now: it is shown only once. You must change it at the first sign-in.');
  log('================================================================');
  log('');
}

/** Greenfield bootstrap inserts a non-bcrypt stub. A real hash starts with `$2`. */
export function isPlaceholderPasswordHash(hash: string | null | undefined): boolean {
  const value = hash?.trim() ?? '';
  return value.length === 0 || !value.startsWith('$2');
}

/** True when an existing admin row is still the greenfield stub (no email or non-bcrypt hash). */
export function isGreenfieldAdminStub(row: { email?: string | null; passwordHash?: string | null }): boolean {
  return !row.email?.trim() || isPlaceholderPasswordHash(row.passwordHash);
}

/**
 * Replace the greenfield stub with a real hash. A real password is left alone unless
 * `APPENDO_ADMIN_PASSWORD` is set explicitly. A production-generated password is announced once.
 */
export async function ensureBootstrapAdminPassword(
  processEnv: NodeJS.ProcessEnv = process.env,
  isProduction: boolean = appEnv.isProduction,
): Promise<BootstrapAdminPasswordSource | 'kept' | 'missing'> {
  const explicit = passwordFromEnv(processEnv, isProduction) !== null;
  const user = await getUserModel().findOne({
    attributes: ['id', 'email', 'passwordHash'],
    where: { username: 'admin' },
    raw: true,
  });
  if (!user) return 'missing';
  if (!explicit && !isGreenfieldAdminStub(user)) return 'kept';
  const resolved = resolveBootstrapAdminPassword(processEnv, isProduction);
  await getUserModel().update(
    {
      passwordHash: await hashPassword(resolved.password),
      email: user.email?.trim() ? user.email : 'admin@append.os',
      // #437 — a generated one-time password must be replaced at the first sign-in.
      mustChangePassword: resolved.source === 'generated',
    },
    { where: { id: user.id } },
  );
  if (resolved.source === 'generated') {
    announceGeneratedAdminPassword(resolved.password);
  }
  return resolved.source;
}
