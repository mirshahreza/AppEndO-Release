import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

import { env as appEnv } from '../config/env';
import { getUserModel } from '../domain/users/userSequelizeModels';

/** Development-only seed password (README, setup.ts, e2e). Never used in production (SEC-1-4). */
export const DEV_ADMIN_PASSWORD = 'admin123';

/** Optional override for the seeded `admin` password (at least 8 characters). */
export const ADMIN_PASSWORD_ENV = 'APPENDO_ADMIN_PASSWORD';

export type BootstrapAdminPasswordSource = 'env' | 'dev-default' | 'generated';

export type BootstrapAdminPassword = {
  password: string;
  source: BootstrapAdminPasswordSource;
};

const generateAdminPassword = (): string => randomBytes(18).toString('base64url');

/**
 * SEC-1-4 — the bootstrap `admin` password.
 * `APPENDO_ADMIN_PASSWORD` (8+ characters) wins. Otherwise development keeps the documented
 * dev password, and production gets a random one that the caller must show once.
 */
export function resolveBootstrapAdminPassword(
  processEnv: NodeJS.ProcessEnv = process.env,
  isProduction: boolean = appEnv.isProduction,
): BootstrapAdminPassword {
  const fromEnv = processEnv[ADMIN_PASSWORD_ENV]?.trim() ?? '';
  if (fromEnv.length >= 8) return { password: fromEnv, source: 'env' };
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
  const explicit = (processEnv[ADMIN_PASSWORD_ENV]?.trim().length ?? 0) >= 8;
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
      passwordHash: bcrypt.hashSync(resolved.password, 10),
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
