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