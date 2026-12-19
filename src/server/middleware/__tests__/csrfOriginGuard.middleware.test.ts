import { describe, expect, it } from 'vitest';
import { isCsrfOriginAllowed, readCsrfTrustedOrigins, type CsrfOriginInput } from '../csrfOriginGuard.middleware';

const base: CsrfOriginInput = {
  method: 'POST',
  hasSessionCookie: true,
  secFetchSite: null,
  origin: null,
  referer: null,
  requestHostname: 'app.example.com',
  isProduction: true,
  trustedOrigins: [],
};
const allowed = (patch: Partial<CsrfOriginInput>) => isCsrfOriginAllowed({ ...base, ...patch });

describe('csrfOriginGuard (SEC-3-1)', () => {
  it('ignores safe methods and requests without a session cookie', () => {
    expect(allowed({ method: 'GET', secFetchSite: 'cross-site' })).toBe(true);
    expect(allowed({ hasSessionCookie: false, secFetchSite: 'cross-site', origin: 'https://evil.test' })).toBe(true);
  });

  it('trusts the browser Sec-Fetch-Site header first', () => {
    expect(allowed({ secFetchSite: 'same-origin' })).toBe(true);
    expect(allowed({ secFetchSite: 'none' })).toBe(true);
    expect(allowed({ secFetchSite: 'cross-site', origin: 'https://evil.test' })).toBe(false);
    expect(allowed({ secFetchSite: 'same-site', origin: 'https://other.example.com' })).toBe(false);
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      expect(allowed({ method, secFetchSite: 'cross-site', origin: 'https://evil.test' })).toBe(false);
    }
  });

  it('lets an explicitly trusted origin through', () => {
    expect(allowed({
      secFetchSite: 'cross-site',
      origin: 'https://partner.example.org',
      trustedOrigins: ['https://partner.example.org'],
    })).toBe(true);
  });

  it('falls back to Origin / Referer hostname for browsers without Sec-Fetch-Site', () => {
    expect(allowed({ origin: 'https://app.example.com' })).toBe(true);
    // Reverse proxy dropped the port from Host — hostname still matches.
    expect(allowed({ origin: 'https://app.example.com:22224' })).toBe(true);
    expect(allowed({ origin: 'https://evil.test' })).toBe(false);
    expect(allowed({ origin: 'null' })).toBe(false);
    expect(allowed({ referer: 'https://app.example.com/studio/users' })).toBe(true);
    expect(allowed({ referer: 'https://evil.test/page' })).toBe(false);
    expect(allowed({ referer: 'not a url' })).toBe(false);
  });

  it('allows non-browser callers that send no origin signal at all', () => {
    expect(allowed({})).toBe(true);
  });

  it('accepts the Vite child port on loopback only in development', () => {
    const dev = { requestHostname: '127.0.0.1', secFetchSite: 'same-site', origin: 'http://127.0.0.1:1100' };
    expect(allowed({ ...dev, isProduction: false })).toBe(true);
    expect(allowed({ ...dev, isProduction: true })).toBe(false);
    expect(allowed({ ...dev, isProduction: false, origin: 'https://evil.test' })).toBe(false);
  });

  it('parses APPENDO_CSRF_TRUSTED_ORIGINS into normalized origins', () => {
    expect(readCsrfTrustedOrigins(' https://a.example.com/path , bad, https://b.example.com:8443 ,'))
      .toEqual(['https://a.example.com', 'https://b.example.com:8443']);
    expect(readCsrfTrustedOrigins(undefined)).toEqual([]);
  });
});
