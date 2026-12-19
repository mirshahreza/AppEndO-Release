import { describe, expect, it } from 'vitest';

import {
  announceGeneratedAdminPassword,
  DEV_ADMIN_PASSWORD,
  isGreenfieldAdminStub,
  isPlaceholderPasswordHash,
  resolveBootstrapAdminPassword,
} from '../bootstrapAdminPassword';

describe('bootstrap admin password', () => {
  it('uses APPENDO_ADMIN_PASSWORD when it is at least 8 characters, in any environment', () => {
    expect(resolveBootstrapAdminPassword({ APPENDO_ADMIN_PASSWORD: 'collector-secret' }, false))
      .toEqual({ password: 'collector-secret', source: 'env' });
    expect(resolveBootstrapAdminPassword({ APPENDO_ADMIN_PASSWORD: 'collector-secret' }, true))
      .toEqual({ password: 'collector-secret', source: 'env' });
  });

  it('keeps the documented dev password only in development', () => {
    expect(resolveBootstrapAdminPassword({}, false)).toEqual({ password: DEV_ADMIN_PASSWORD, source: 'dev-default' });
    expect(resolveBootstrapAdminPassword({ APPENDO_ADMIN_PASSWORD: 'short' }, false).source).toBe('dev-default');
  });

  it('never uses a fixed password in production (SEC-1-4)', () => {
    const first = resolveBootstrapAdminPassword({}, true);
    const second = resolveBootstrapAdminPassword({ APPENDO_ADMIN_PASSWORD: 'short' }, true);
    expect(first.source).toBe('generated');
    expect(first.password).not.toBe(DEV_ADMIN_PASSWORD);
    expect(first.password.length).toBeGreaterThanOrEqual(20);
    expect(second.source).toBe('generated');
    expect(second.password).not.toBe(first.password);
  });

  it('announces a generated password once with the username', () => {
    const lines: string[] = [];
    announceGeneratedAdminPassword('Zx9-random', (line) => lines.push(line));
    expect(lines.filter((line) => line.includes('Zx9-random'))).toHaveLength(1);
    expect(lines.some((line) => line.includes('username: admin'))).toBe(true);
  });

  it('treats empty and non-bcrypt hashes as placeholders', () => {
    expect(isPlaceholderPasswordHash(null)).toBe(true);
    expect(isPlaceholderPasswordHash('')).toBe(true);
    expect(isPlaceholderPasswordHash('not-a-hash')).toBe(true);
    expect(isPlaceholderPasswordHash('$2b$10$abcdefghijklmnopqrstuv')).toBe(false);
  });

  it('only treats a stub admin row as replaceable', () => {
    expect(isGreenfieldAdminStub({ email: '', passwordHash: '$2b$10$abcdefghijklmnopqrstuv' })).toBe(true);
    expect(isGreenfieldAdminStub({ email: 'a@b.c', passwordHash: 'stub' })).toBe(true);
    expect(isGreenfieldAdminStub({ email: 'a@b.c', passwordHash: '$2b$10$abcdefghijklmnopqrstuv' })).toBe(false);
  });
});
