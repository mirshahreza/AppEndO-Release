import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import {
  isCultureAllowedForPortal,
  resolvePortalFallbackCulture,
} from '../../shared/api/contracts/platform/portalAllowedCultures';
import { resolvePortalRegistryKey } from '../../shared/api/contracts/platform/experienceManifest';
import { getShellByKey } from './platformConfigHelpers';

/**
 * When `pathname` is `/{culture}/{portal}/…` and the portal locks that culture,
 * returns the same path under the portal's fallback culture; otherwise `null`.
 */
export function resolvePortalCultureLockRedirect(
  pathname: string,
  config: PlatformRuntimeConfig,
  enabledCultureIds: readonly string[],
  defaultCultureId: string,
): string | null {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    return null;
  }

  const [cultureId, portalSegment, ...rest] = segments;
  if (!enabledCultureIds.includes(cultureId)) {
    return null;
  }

  const shell = getShellByKey(config, resolvePortalRegistryKey(portalSegment))
    ?? getShellByKey(config, portalSegment);
  if (!shell?.enabled || shell.entryMode === 'redirect') {
    return null;
  }
  if (isCultureAllowedForPortal(shell.allowedCultures, cultureId)) {
    return null;
  }

  const fallbackCulture = resolvePortalFallbackCulture(
    shell.allowedCultures,
    enabledCultureIds,
    defaultCultureId,
  );
  if (!fallbackCulture || fallbackCulture === cultureId) {
    return null;
  }

  const trailingSlash = pathname.length > 1 && pathname.endsWith('/') ? '/' : '';
  return `/${[fallbackCulture, portalSegment, ...rest].join('/')}${trailingSlash}`;
}
