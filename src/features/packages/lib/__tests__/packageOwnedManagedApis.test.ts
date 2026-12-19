/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import {
  isManagedApiCoveredByPackage,
  managedApiPathMatchesEdgeBasePath,
} from '../packageOwnedManagedApis';

describe('packageOwnedManagedApis', () => {
  it('matches Data API list and item paths to a packed Edge API base path', () => {
    expect(managedApiPathMatchesEdgeBasePath('/api/shop/contents', '/api/shop/contents')).toBe(true);
    expect(managedApiPathMatchesEdgeBasePath('/api/shop/contents/:pk', '/api/shop/contents')).toBe(true);
    expect(managedApiPathMatchesEdgeBasePath('/api/shop/contents-extra', '/api/shop/contents')).toBe(false);
    expect(managedApiPathMatchesEdgeBasePath('/api/shop-site/public', '/api/shop/contents')).toBe(false);
  });

  it('treats packed Edge API operations as already in the package', () => {
    const packed = {
      existingApis: [] as Array<{ id: string; path: string }>,
      packedEdgeApiBasePaths: ['/api/shop/contents', '/api/shop/tags'],
    };
    expect(isManagedApiCoveredByPackage(
      { id: 'shop-contents.shop-contents-list', path: '/api/shop/contents' },
      packed,
    )).toBe(true);
    expect(isManagedApiCoveredByPackage(
      { id: 'shop-contents.shop-contents-getone', path: '/api/shop/contents/:pk' },
      packed,
    )).toBe(true);
    expect(isManagedApiCoveredByPackage(
      { id: 'other.health', path: '/api/other/health' },
      packed,
    )).toBe(false);
  });

  it('matches packed capabilities.apis by id or path', () => {
    const packed = {
      existingApis: [{ id: 'get-demo-health-1', path: '/api/demo/health' }],
      packedEdgeApiBasePaths: [] as string[],
    };
    expect(isManagedApiCoveredByPackage(
      { id: 'get-demo-health-1', path: '/api/demo/health' },
      packed,
    )).toBe(true);
    expect(isManagedApiCoveredByPackage(
      { id: 'fn-live-id', path: '/api/demo/health' },
      packed,
    )).toBe(true);
  });
});
