// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  registerClientVerticalExtension,
  resetClientVerticalExtensionsForTests,
  type PublicPortalExtension,
} from '../../../app/platform/clientVerticalExtension';
import { formatShellBootDocumentTitle } from '../shellBrowserDocumentTitle';
import {
  PORTAL_BRAND_CACHE_KEY,
  cachePortalBrand,
  guessPortalSegmentFromPathname,
  primePortalBrandCacheFromShells,
  readCachedPortalBrand,
  readCachedPortalBrandForPathname,
  resolvePortalLoadingBrandForPathname,
} from '../portalBrandCache';

/** The bundled mark and the boot title come from the installed package. */
const registerPortalPackage = () => registerClientVerticalExtension({
  publicPortal: {
    portalSegment: 'private-vertical',
    brand: {
      logoUrl: '/assets/private-vertical/mark-blue.png',
      shellKey: 'private-vertical',
      windowTitle: 'Sample Portal',
    },
    pathnameHasPortalSegment: (pathname: string) => pathname.split('/').includes('private-vertical'),
    isPublicPortalPathname: (pathname: string) => pathname.startsWith('/iq/private-vertical/'),
    resolveBootDocumentTitle: () => 'Sample Portal',
    shouldReplaceRegistryDocumentTitle: () => false,
  } as unknown as PublicPortalExtension,
});

describe('portal brand cache', () => {
  afterEach(() => {
    localStorage.clear();
    resetClientVerticalExtensionsForTests();
  });

  it('guesses the portal segment from a culture URL', () => {
    expect(guessPortalSegmentFromPathname('/us/studio/users')).toBe('studio');
    // appendo-package:private-vertical:start
    expect(guessPortalSegmentFromPathname('/iq/private-vertical/self-registration')).toBe('private-vertical');
    // appendo-package:private-vertical:end
    expect(guessPortalSegmentFromPathname('/us')).toBe('home');
    expect(guessPortalSegmentFromPathname('/login')).toBe('');
  });

  it('stores and reads a safe portal logo', () => {
    cachePortalBrand('shop', {
      logoUrl: '/assets/workspace/portals/shop/logo.png',
      title: 'Shop',
    });
    // The cached title is the boot document title, as the loading splash shows it.
    expect(readCachedPortalBrand('shop')).toEqual({
      logoUrl: '/assets/workspace/portals/shop/logo.png',
      title: formatShellBootDocumentTitle('Shop'),
    });
    expect(readCachedPortalBrandForPathname('/us/shop/home')).toEqual({
      logoUrl: '/assets/workspace/portals/shop/logo.png',
      title: formatShellBootDocumentTitle('Shop'),
    });
    expect(localStorage.getItem(PORTAL_BRAND_CACHE_KEY)).toContain('shop');
  });

  // appendo-package:private-vertical:start
  it('falls back to the bundled private-vertical mark when cache and shells are empty', () => {
    registerPortalPackage();
    expect(resolvePortalLoadingBrandForPathname('/iq/private-vertical/self-registration')).toEqual({
      logoUrl: '/assets/private-vertical/mark-blue.png',
    });
  });

  it('resolves loading brand from boot shells for culture portal URLs', () => {
    registerPortalPackage();
    const brand = resolvePortalLoadingBrandForPathname('/iq/private-vertical/self-registration', [
      {
        shellKey: 'private-vertical',
        name: 'private-vertical',
        brand: {
          logoUrl: '/assets/workspace/portals/private-vertical/logo.png',
          title: 'private-vertical portal',
        },
      } as never,
    ]);
    expect(brand).toEqual({
      logoUrl: '/assets/workspace/portals/private-vertical/logo.png',
      title: 'Sample Portal',
      windowTitle: 'private-vertical portal',
    });
  });

  it('seeds cache from portal shell brand (Settings → Portals)', () => {
    registerPortalPackage();
    window.history.replaceState({}, '', '/iq/private-vertical/self-registration');
    primePortalBrandCacheFromShells([
      {
        shellKey: 'private-vertical',
        name: 'private-vertical',
        entry: 'core:AdminLayout',
        surface: 'studio',
        enabled: true,
        brand: {
          logoUrl: '/assets/workspace/portals/private-vertical/logo.png',
          title: 'private-vertical portal',
        },
      } as never,
    ]);
    expect(readCachedPortalBrand('private-vertical')).toEqual({
      logoUrl: '/assets/workspace/portals/private-vertical/logo.png',
      title: 'Sample Portal',
      windowTitle: 'private-vertical portal',
    });
  });
  // appendo-package:private-vertical:end

  it('ignores unsafe cached logo URLs', () => {
    localStorage.setItem(PORTAL_BRAND_CACHE_KEY, JSON.stringify({
      shop: { logoUrl: 'javascript:alert(1)', title: '<b>x</b>' },
    }));
    expect(readCachedPortalBrand('shop')).toBeNull();
  });
});
