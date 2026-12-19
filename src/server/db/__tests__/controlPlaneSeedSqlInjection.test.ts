import { describe, expect, it } from 'vitest';
import {
  assertControlPlaneSequenceTarget,
  buildBuiltinRolesMergeSqlServer,
} from '../controlPlaneSeed';

describe('control-plane seed raw SQL (SEC-1-3)', () => {
  const hostile = "x'); DROP TABLE base_users; --";

  it('binds role values as parameters and never puts them in the statement text', () => {
    const { sql, params } = buildBuiltinRolesMergeSqlServer(
      [{ id: 101, name: hostile, note: `${hostile} note` }],
      '42',
    );
    expect(sql).not.toContain('DROP TABLE');
    expect(sql).not.toContain(hostile);
    expect(sql).toContain('($1, $2, $3, $4, $5)');
    expect(params).toEqual([101, hostile, `${hostile} note`, '42', '42']);
  });

  it('numbers placeholders across several rows and keeps the fixed IDENTITY_INSERT text', () => {
    const { sql, params } = buildBuiltinRolesMergeSqlServer(
      [
        { id: 1, name: 'ADMIN', note: 'a' },
        { id: 2, name: 'DEVELOPER', note: 'b' },
      ],
      null,
    );
    expect(sql).toContain('($6, $7, $8, $9, $10)');
    expect(sql).toContain('SET IDENTITY_INSERT [base_roles] ON;');
    expect(params).toHaveLength(10);
    expect(params[3]).toBeNull();
  });

  it('refuses identifiers outside the allowlist', () => {
    expect(() => assertControlPlaneSequenceTarget('base_users', 'id')).not.toThrow();
    expect(() => assertControlPlaneSequenceTarget(`base_users; ${hostile}`, 'id')).toThrow();
    expect(() => assertControlPlaneSequenceTarget('base_users', 'id) FROM base_users; --')).toThrow();
    expect(() => assertControlPlaneSequenceTarget('base_settings', 'id')).toThrow();
  });
});
