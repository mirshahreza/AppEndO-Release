import { describe, expect, it } from 'vitest';
import { resolveBootstrapAdminPassword } from '../../../db/bootstrapAdminPassword';
import { assertPasswordPolicy } from '../passwordPolicy';

const check = (password: string, roles: string[] = ['STAFF']) => () => (
  assertPasswordPolicy(password, { roles, username: 'maryam.k', email: 'm.karimi@example.com' })
);

describe('password policy (#327 L9)', () => {
  it('asks 8 characters of everyone and 12 of administrators and developers', () => {
    expect(check('blue kit')).not.toThrow();
    expect(check('blue ki')).toThrow('at least 8');
    for (const role of ['ADMIN', 'developer']) {
      expect(check('blue kit 11', [role])).toThrow('at least 12');
      expect(check('blue kit 112', [role])).not.toThrow();
    }
  });

  it('refuses common passwords and the account name, and asks for no kinds of characters', () => {
    expect(check('Password123')).toThrow('too common');
    expect(check('Maryam.K')).toThrow('too common');
    expect(check('m.karimi@example.com')).toThrow('too common');
    expect(check('قایق آبی روی رود')).not.toThrow();
  });

  it('refuses what bcrypt would cut off, counted in bytes', () => {
    expect(check('blue kite '.repeat(7) + 'ab')).not.toThrow();
    expect(check(`${'blue kite '.repeat(7) + 'ab'}x`)).toThrow('72 bytes');
    expect(check('ب'.repeat(37))).toThrow('72 bytes');
  });

  it('does not take a short administrator password from the environment in production', () => {
    const env = { APPENDO_ADMIN_PASSWORD: 'short-pass1' };
    expect(resolveBootstrapAdminPassword(env, true).source).toBe('generated');
    expect(resolveBootstrapAdminPassword(env, false)).toEqual({ password: 'short-pass1', source: 'env' });
  });
});
