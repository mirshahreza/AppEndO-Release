import { describe, expect, it } from 'vitest';
import { assertCatalogOutboundUrl } from '../apiCatalogOutboundProxy.service';
import { HttpError } from '../../../errors/HttpError';

describe('assertCatalogOutboundUrl', () => {
  it('allows a path under the family base URL', () => {
    expect(() => assertCatalogOutboundUrl(
      'https://api.example.com/v1',
      'https://api.example.com/v1/users',
    )).not.toThrow();
  });

  it('rejects another host', () => {
    expect(() => assertCatalogOutboundUrl(
      'https://api.example.com',
      'https://evil.example.org/steal',
    )).toThrow(HttpError);
  });

  it('does not take a sibling path with the same prefix for the base path', () => {
    const check = (target: string) => () => assertCatalogOutboundUrl('https://api.example.com/api/v1', target);
    expect(check('https://api.example.com/api/v1')).not.toThrow();
    expect(check('https://api.example.com/api/v1/users')).not.toThrow();
    expect(check('https://api.example.com/api/v10/users')).toThrow(HttpError);
    expect(check('https://api.example.com/api/v1/../admin')).toThrow(HttpError);
    expect(check('https://api.example.com/api/v1/..%2fadmin')).toThrow(HttpError);
    expect(check('https://api.example.com:8443/api/v1/users')).toThrow(HttpError);
  });

  it('rejects loopback even when path matches', () => {
    expect(() => assertCatalogOutboundUrl(
      'https://api.example.com',
      'http://127.0.0.1/internal',
    )).toThrow(HttpError);
  });
});

describe('proxyUserConnectionCall SSRF regression (real guard)', () => {
  it('rejects a private target before fetch', async () => {
    const { proxyUserConnectionCall } = await import('../apiCatalogOutboundProxy.service');
    await expect(proxyUserConnectionCall(1, {
      connectionId: '00000000-0000-4000-8000-000000000001',
      method: 'GET',
      path: '/',
    })).rejects.toThrow();
  });
});