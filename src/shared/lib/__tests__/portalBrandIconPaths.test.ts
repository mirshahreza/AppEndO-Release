import { describe, expect, it } from 'vitest';
import {
  parsePortalWorkspaceLogoSegment,
  portalWorkspaceBrandIconPackUrls,
} from '../portalBrandIconPaths';

describe('portalBrandIconPaths', () => {
  it('parses workspace portal logo URLs', () => {
    expect(parsePortalWorkspaceLogoSegment('/assets/workspace/portals/shop/logo.png')).toBe('shop');
  });

  it('builds a standard brand pack under portals/{segment}/brand/', () => {
    const pack = portalWorkspaceBrandIconPackUrls('shop');
    expect(pack.favicon32).toBe('/assets/workspace/portals/shop/brand/favicon-32.png');
    expect(pack.icon192).toBe('/assets/workspace/portals/shop/brand/pwa-192x192.png');
    expect(pack.appleTouch180).toBe('/assets/workspace/portals/shop/brand/apple-touch-icon-180x180.png');
  });
});