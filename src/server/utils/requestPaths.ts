import type { Request } from 'express';
import { WEB_FONTS_PLATFORM_ASSETS_URL_PREFIX } from '../../shared/lib/platformWebFonts';

export const getRequestPathname = (req: Request): string => (
  (req.originalUrl || req.url || '').split('?')[0] || ''
);

export const isApiRequestPath = (pathname: string): boolean => pathname === '/api' || pathname.startsWith('/api/');

const isPwaRuntimePath = (pathname: string): boolean => pathname === '/manifest.webmanifest';

const isPwaPlatformAssetsPath = (pathname: string): boolean =>
  pathname === '/assets/platform/pwa' || pathname.startsWith('/assets/platform/pwa/');

const isWorkspaceAssetsPath = (pathname: string): boolean =>
  pathname === '/assets/workspace' || pathname.startsWith('/assets/workspace/');

const isWebFontsPlatformAssetsPath = (pathname: string): boolean =>
  pathname === WEB_FONTS_PLATFORM_ASSETS_URL_PREFIX
  || pathname.startsWith(`${WEB_FONTS_PLATFORM_ASSETS_URL_PREFIX}/`);

export const shouldBypassSpaDevMiddleware = (req: Request): boolean => {
  const pathname = getRequestPathname(req);
  return isApiRequestPath(pathname)
    || isPwaRuntimePath(pathname)
    || isWorkspaceAssetsPath(pathname)
    || isPwaPlatformAssetsPath(pathname)
    || isWebFontsPlatformAssetsPath(pathname);
};

const DIST_HASHED_ASSET_PATH = /^\/(?:assets|fonts)\/.+\.[a-z0-9]+$/i;

/** PWA workbox chunks at dist root — must 404 when missing, not SPA index.html. */
const isPwaRuntimeChunkPath = (pathname: string): boolean =>
  pathname === '/sw.js' || /^\/workbox-[a-z0-9]+\.js$/i.test(pathname);

/**
 * Production SPA catch-all: only unknown client routes get index.html.
 * Missing hashed bundles must not return HTML (breaks SW/cache recovery after deploy).
 */
export const shouldServeSpaIndexHtmlForPath = (pathname: string): boolean => {
  const normalized = (pathname || '/').split('?')[0] || '/';
  if (isApiRequestPath(normalized) || isPwaRuntimePath(normalized)) {
    return false;
  }
  if (isPwaRuntimeChunkPath(normalized) || DIST_HASHED_ASSET_PATH.test(normalized)) {
    return false;
  }
  return true;
};
