import { describe, expect, it } from 'vitest';
import { checkRequiredAppVersion } from '../requiredAppVersion';

describe('checkRequiredAppVersion', () => {
  it('accepts empty required range', () => {
    expect(checkRequiredAppVersion('', '1.0.0')).toEqual({ ok: true });
    expect(checkRequiredAppVersion(undefined, '1.0.0')).toEqual({ ok: true });
  });

  it('accepts matching semver range', () => {
    expect(checkRequiredAppVersion('>=1.0.0 <2.0.0', '1.5.0')).toEqual({ ok: true });
  });

  it('rejects incompatible platform version', () => {
    expect(checkRequiredAppVersion('>=2.0.0', '1.9.9')).toEqual({
      ok: false,
      platformVersion: '1.9.9',
      requiredAppVersion: '>=2.0.0',
    });
  });

  it('accepts legacy studio default >=1.0.0 on 0.0.x platform ship line', () => {
    expect(checkRequiredAppVersion('>=1.0.0', '0.0.50')).toEqual({ ok: true });
    expect(checkRequiredAppVersion('>=1.0.0 <2.0.0', '0.0.50')).toEqual({ ok: true });
  });

  it('enforces explicit minimums above the running platform', () => {
    expect(checkRequiredAppVersion('>=0.0.51', '0.0.50')).toEqual({
      ok: false,
      platformVersion: '0.0.50',
      requiredAppVersion: '>=0.0.51',
    });
  });
});