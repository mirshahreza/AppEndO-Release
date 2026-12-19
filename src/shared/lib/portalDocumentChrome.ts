import {
  DEFAULT_PORTAL_LOGO_URL,
  isAllowedPortalBrandLogoUrl,
} from '../api/contracts/platform/portalBrand';
import { isDefaultAppEndBrandLogoUrl } from '../../config/appendoBrandAssets';
import { brandIconPackUrlsFromRoot } from '../../config/brandIconPack';
import { findProductBrandBySegment } from '../../config/productBrandRegistry';
import {
  getPublicPortalExtension,
  isVerticalPortalSegment,
  type PublicPortalDocumentIcons,
} from '../../app/platform/clientVerticalExtension';

import {
  parsePortalWorkspaceLogoSegment,
  portalWorkspaceBrandIconPackUrls,
} from './portalBrandIconPaths';
import { guessPortalSegmentFromPathname, readCachedPortalBrandForPathname } from './portalBrandCache';

const PORTAL_FAVICON_TYPE_BY_EXT: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
};

function resolveLinkType(pathOnly: string): string | undefined {
  const ext = pathOnly.split('.').pop()?.toLowerCase();
  if (!ext) {
    return undefined;
  }
  return PORTAL_FAVICON_TYPE_BY_EXT[ext];
}

type PortalBrandDocumentIcons = PublicPortalDocumentIcons;

/** Tab / install icons for a portal shell — workspace packs when available, else the uploaded or bundled mark. */
export function resolvePortalBrandDocumentIcons(
  portalSegment: string,
  logoUrl: string | null | undefined,
): PortalBrandDocumentIcons | null {
  const pathOnly = logoUrl?.trim().split('?')[0];
  if (!pathOnly || pathOnly === DEFAULT_PORTAL_LOGO_URL || isDefaultAppEndBrandLogoUrl(pathOnly)) {
    // No portal logo set: a product with its own brand pack still gets its own tab icons.
    const productBrand = findProductBrandBySegment(portalSegment);
    if (!productBrand) {
      return null;
    }
    const pack = brandIconPackUrlsFromRoot(productBrand.assetRoot);
    return {
      favicon32: pack.favicon32,
      faviconIco: pack.faviconIco,
      icon192: pack.icon192,
      appleTouch: pack.appleTouch180,
    };
  }
  if (!isAllowedPortalBrandLogoUrl(pathOnly)) {
    return null;
  }

  const workspaceLogoSegment = parsePortalWorkspaceLogoSegment(pathOnly);
  if (workspaceLogoSegment) {
    const pack = portalWorkspaceBrandIconPackUrls(workspaceLogoSegment);
    return {
      favicon32: pack.favicon32,
      faviconIco: pack.faviconIco,
      icon192: pack.icon192,
      appleTouch: pack.appleTouch180,
    };
  }

  const verticalIcons = getPublicPortalExtension()?.resolveDocumentIcons(portalSegment, pathOnly);
  if (verticalIcons) {
    return verticalIcons;
  }

  return {
    favicon32: pathOnly,
    icon192: pathOnly,
    appleTouch: pathOnly,
  };
}

function appendIconLink(rel: string, href: string, sizes?: string, type?: string): void {
  const element = document.createElement('link');
  element.rel = rel;
  element.href = href;
  if (sizes) {
    element.sizes = sizes;
  }
  if (type) {
    element.type = type;
  }
  document.head.appendChild(element);
}

/** Apply favicon + touch icons for the active portal shell. */
export function applyPortalShellDocumentChrome(icons: PortalBrandDocumentIcons): void {
  if (typeof document === 'undefined') {
    return;
  }

  document.head
    .querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')
    .forEach((node) => node.remove());

  const faviconType = resolveLinkType(icons.favicon32) ?? 'image/png';
  appendIconLink('icon', icons.favicon32, '32x32', faviconType);
  appendIconLink('icon', icons.icon192, '192x192', resolveLinkType(icons.icon192) ?? 'image/png');
  if (icons.faviconIco) {
    appendIconLink('icon', icons.faviconIco, '48x48', 'image/x-icon');
  }
  appendIconLink('apple-touch-icon', icons.appleTouch);
}

/** @deprecated Prefer {@link applyPortalShellDocumentChrome} — kept for package institute overrides. */
export function applyPortalDocumentFavicon(logoUrl: string): void {
  const icons = resolvePortalBrandDocumentIcons('', logoUrl);
  if (icons) {
    applyPortalShellDocumentChrome(icons);
    return;
  }

  if (typeof document === 'undefined') {
    return;
  }

  const pathOnly = logoUrl.trim().split('?')[0];
  if (!pathOnly || !isAllowedPortalBrandLogoUrl(pathOnly)) {
    return;
  }

  applyPortalShellDocumentChrome({
    favicon32: pathOnly,
    icon192: pathOnly,
    appleTouch: pathOnly,
  });
}

/** True when the active route should use portal shell icons instead of Settings → PWA defaults. */
export function shouldDeferPlatformPwaDocumentMeta(pathname: string): boolean {
  const segment = guessPortalSegmentFromPathname(pathname);
  if (isVerticalPortalSegment(segment)) {
    return true;
  }
  const cached = readCachedPortalBrandForPathname(pathname);
  return resolvePortalBrandDocumentIcons(segment, cached?.logoUrl) != null;
}

/** @deprecated Use {@link shouldDeferPlatformPwaDocumentMeta}. */
export function isPortalOwnedDocumentChrome(pathname: string): boolean {
  return shouldDeferPlatformPwaDocumentMeta(pathname);
}