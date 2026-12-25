import type { TranslationFn } from '../core/culture/TranslationRuntime';
import { DEFAULT_PWA_SETTINGS, type PwaSettings } from '../shared/api/contracts/settings/pwa';
import {
  brandPathnameForLocation,
  guessPortalSegmentFromPathname,
  readCachedPortalBrandForPathname,
} from '../shared/lib/portalBrandCache';

/**
 * Text of the PWA install / update banners in the culture of the page, named after the portal
 * the user is in. The banners render outside every CultureProvider, so they read the culture
 * from the URL themselves (on `/login`, from its `?return=` path).
 */
export type PwaBannerText = {
  installTitle: string;
  installMessage: string;
  installButton: string;
  dismissButton: string;
  dismissAria: string;
  installReady: string;
  installReadyDismissAria: string;
  updateAvailable: string;
  updateButton: string;
};

export function resolvePwaBannerPathname(location: Pick<Location, 'pathname' | 'search'>): string {
  return brandPathnameForLocation(location);
}

const NON_PORTAL_SEGMENTS = new Set(['', 'home', 'studio', 'login', 'install', 'register']);

/** The portal segment of the page (`/iq/shop/...` → `shop`), or '' outside a portal. */
export function resolvePwaBannerPortalSegment(brandPathname: string): string {
  const segment = guessPortalSegmentFromPathname(brandPathname).trim().toLowerCase();
  return NON_PORTAL_SEGMENTS.has(segment) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(segment) ? '' : segment;
}

/** Manifest URL for the page: the portal's own name when the page is in a portal. */
export function pwaManifestHrefForPortal(segment: string): string {
  return segment ? `/manifest.webmanifest?portal=${encodeURIComponent(segment)}` : '/manifest.webmanifest';
}

/** The portal's name as the server knows it; works signed out, on the first visit. */
export async function loadPwaPortalName(segment: string): Promise<string | null> {
  if (!segment) {
    return null;
  }
  try {
    const response = await fetch(`/api/pwa/portal-name/${encodeURIComponent(segment)}`, { credentials: 'same-origin' });
    if (!response.ok) {
      return null;
    }
    const body = await response.json() as { name?: unknown };
    return typeof body.name === 'string' && body.name.trim() ? body.name.trim() : null;
  } catch {
    return null;
  }
}

/**
 * The portal's own name (its browser-tab title) when the page is in a portal, else the PWA name.
 * `serverName` is the name from {@link loadPwaPortalName}; the brand cache is filled only after sign-in.
 */
export function resolvePwaBannerAppName(
  brandPathname: string,
  config: Pick<PwaSettings, 'name'>,
  serverName?: string | null,
): string {
  if (serverName?.trim()) {
    return serverName.trim();
  }
  const segment = resolvePwaBannerPortalSegment(brandPathname);
  if (segment) {
    const brand = readCachedPortalBrandForPathname(brandPathname);
    const portalName = brand?.windowTitle?.trim() || brand?.title?.trim();
    if (portalName) {
      return portalName;
    }
  }
  return config.name.trim() || DEFAULT_PWA_SETTINGS.name;
}

const withName = (template: string, name: string): string => template.split('{name}').join(name);

/**
 * A setting an admin changed in Settings → PWA is shown as written. A setting still at its
 * built-in English default is replaced by the culture's text.
 */
export function buildPwaBannerText(config: PwaSettings, t: TranslationFn, appName: string): PwaBannerText {
  const pick = (field: keyof PwaSettings, key: string): string => {
    const configured = config[field];
    if (typeof configured === 'string' && configured.trim() && configured !== DEFAULT_PWA_SETTINGS[field]) {
      return configured;
    }
    return withName(t(key, { missing: 'silent' }), appName);
  };

  return {
    installTitle: pick('installPromptTitle', 'pwa.install.title'),
    installMessage: pick('installPromptMessage', 'pwa.install.message'),
    installButton: pick('installButtonLabel', 'pwa.install.button'),
    dismissButton: pick('dismissButtonLabel', 'pwa.install.dismiss'),
    dismissAria: withName(t('pwa.install.dismissAria', { missing: 'silent' }), appName),
    installReady: pick('installReadyMessage', 'pwa.install.ready'),
    installReadyDismissAria: withName(t('pwa.install.readyDismissAria', { missing: 'silent' }), appName),
    updateAvailable: pick('updateAvailableMessage', 'pwa.update.available'),
    updateButton: pick('updateButtonLabel', 'pwa.update.button'),
  };
}

/**
 * Translation lookup in the culture of `brandPathname` (`/iq/...` → `iq`). Loaded on demand,
 * only when a banner shows, so the boot chunk stays small.
 */
export async function loadPwaBannerTranslation(brandPathname: string): Promise<TranslationFn> {
  const [
    { resolveCultureFromPathname },
    { loadEmbeddedCultureBundle },
    { loadEnglishCatalog },
    { createTranslationRuntime },
  ] = await Promise.all([
    import('../core/culture/CultureUrlResolver'),
    import('../core/culture/embeddedTranslationBundles'),
    import('../core/culture/englishCatalog'),
    import('../core/culture/TranslationRuntime'),
  ]);
  const cultureId = resolveCultureFromPathname(brandPathname).cultureId?.trim() || 'us';
  const bundle = await loadEmbeddedCultureBundle(cultureId);
  return createTranslationRuntime(bundle, { ...await loadEnglishCatalog() }).t;
}
