import { describe, expect, it } from 'vitest';
import {
  buildOtpauthUri,
  decodeBase32,
  encodeBase32,
  findTotpStep,
  generateRecoveryCode,
  generateTotpSecret,
  parseSecondFactorCode,
  totpCodeOfStep,
  totpStepAt,
} from '../totp';

// RFC 6238, appendix B: the SHA-1 vectors.
const KEY = Buffer.from('12345678901234567890', 'ascii');
const VECTORS: Array<[number, string]> = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('totp (#327)', () => {
  it.each(VECTORS)('gives the RFC 6238 code at second %i', (seconds, code) => {
    const step = totpStepAt(seconds * 1000);
    expect(totpCodeOfStep(KEY, step, 8)).toBe(code);
    expect(totpCodeOfStep(KEY, step)).toBe(code.slice(2));
  });

  it('writes and reads base32 as RFC 4648 does', () => {
    expect(encodeBase32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(decodeBase32('mzxw 6ytb-oi==').toString()).toBe('foobar');
    expect(() => decodeBase32('MZ1')).toThrow();
  });

  it('makes a 160-bit key', () => {
    expect(decodeBase32(generateTotpSecret())).toHaveLength(20);
    expect(generateTotpSecret()).not.toBe(generateTotpSecret());
  });

  it('takes the step before and after, and no other', () => {
    const secret = encodeBase32(KEY);
    const now = 1_700_000_000_000;
    const step = totpStepAt(now);
    for (const offset of [-1, 0, 1]) {
      expect(findTotpStep(secret, totpCodeOfStep(KEY, step + offset), now)).toBe(step + offset);
    }
    for (const offset of [-2, 2]) {
      expect(findTotpStep(secret, totpCodeOfStep(KEY, step + offset), now)).toBeNull();
    }
    expect(findTotpStep(secret, '12345', now)).toBeNull();
  });

  it('reads codes as people type them', () => {
    expect(parseSecondFactorCode(' 123 456 ')).toEqual({ kind: 'totp', value: '123456' });
    expect(parseSecondFactorCode('\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6')).toEqual({ kind: 'totp', value: '123456' });
    const code = generateRecoveryCode();
    expect(code).toMatch(/^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);
    expect(parseSecondFactorCode(code.toLowerCase())).toEqual({ kind: 'recovery', value: code.replace(/-/g, '') });
    expect(parseSecondFactorCode('hello')).toBeNull();
  });

  it('writes the address an authenticator app reads', () => {
    const uri = new URL(buildOtpauthUri({ issuer: 'AppEndO', account: 'a+b@example.com', secret: 'ABC' }));
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.searchParams.get('secret')).toBe('ABC');
    expect(uri.searchParams.get('issuer')).toBe('AppEndO');
    expect(decodeURIComponent(uri.pathname)).toContain('AppEndO:a+b@example.com');
  });
});
