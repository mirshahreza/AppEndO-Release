import { describe, expect, it } from 'vitest';
import {
  rootRedirectLoginLocation,
  sanitizeSameOriginRootRedirect,
} from '../rootRedirectPath';

describe('sanitizeSameOriginRootRedirect', () => {
  it('accepts a same-origin path and keeps its query and hash', () => {
    expect(sanitizeSameOriginRootRedirect('  /iq/shop  ')).toBe('/iq/shop');
    expect(sanitizeSameOriginRootRedirect('/iq/shop?tab=1#members')).toBe('/iq/shop?tab=1#members');
  });

  it('treats empty and non-strings as unset', () => {
    expect(sanitizeSameOriginRootRedirect('')).toBeNull();
    expect(sanitizeSameOriginRootRedirect('   ')).toBeNull();
    expect(sanitizeSameOriginRootRedirect(undefined)).toBeNull();
    expect(sanitizeSameOriginRootRedirect(null)).toBeNull();
  });

  it('rejects open redirects and paths the root redirect must not target', () => {
    const rejected = [
      'https://evil.example/phish',
      'http://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/%2f%2fevil.example',
      '/iq/shop\r\nLocation: https://evil.example',
      '/%0d%0aLocation:https://evil.example',
      '/',
      '/login',
      '/login/next',
      '/api',
      '/api/health',
      '/api/ready',
      '/install',
      '/install/database',
      '/assets/app.js',
      '/health',
      'javascript:alert(1)',
    ];
    for (const value of rejected) {
      expect(sanitizeSameOriginRootRedirect(value), value).toBeNull();
    }
  });
});

describe('rootRedirectLoginLocation', () => {
  it('sends anonymous visitors to login and preserves the target as the return path', () => {
    expect(rootRedirectLoginLocation('/iq/shop')).toBe('/login?return=%2Fiq%2Fshop');
    expect(rootRedirectLoginLocation('/iq/shop?tab=1')).toBe(
      '/login?return=%2Fiq%2Fshop%3Ftab%3D1',
    );
  });
});
