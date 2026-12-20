import type { PlatformRuntimeConfig, PlatformShell } from '../../shared/api/contracts/platform/types';
import {
  isCultureAllowedForPortal,
  resolvePortalDefaultCulture,
} from '../../shared/api/contracts/platform/portalAllowedCultures';
import { resolvePortalRegistryKey } from '../../shared/api/contracts/platform/experienceManifest';
import { getShellByKey } from './platformConfigHelpers';

function findPortalShell(config: PlatformRuntimeConfig, portalSegment: string): PlatformShell | undefined {
  return getShellByKey(config, resolvePortalRegistryKey(portalSegment))
    ?? getShellByKey(config, portalSegment);
}

function buildPortalPath(cultureId: string, segments: readonly string[], pathname: string): string {
  const trailingSlash = pathname.length > 1 && pathname.endsWith('/') ? '/' : '';
  return `/${[cultureId, ...segments].join('/')}${trailingSlash}`;
}

/**
 * When `pathname` is `/{culture}/{portal}/…` and the portal locks that culture,
 * returns the same path under the portal's default culture; otherwise `null`.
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

  const shell = findPortalShell(config, portalSegment);
  if (!shell?.enabled || shell.entryMode === 'redirect') {
    return null;
  }
  if (isCultureAllowedForPortal(shell.allowedCultures, cultureId)) {
    return null;
  }

  const fallbackCulture = resolvePortalDefaultCulture(shell, enabledCultureIds, defaultCultureId);
  if (!fallbackCulture || fallbackCulture === cultureId) {
    return null;
  }

  return buildPortalPath(fallbackCulture, [portalSegment, ...rest], pathname);
}

/**
 * When `pathname` is `/{portal}/…` with no culture segment and `{portal}` is an enabled portal,
 * returns the same path under the portal's default culture (#126); otherwise `null`.
 * Redirect-mode portals get the app default; their own redirect then applies.
 */
export function resolvePortalCultureLessRedirect(
  pathname: string,
  config: PlatformRuntimeConfig,
  enabledCultureIds: readonly string[],
  defaultCultureId: string,
): string | null {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0 || enabledCultureIds.includes(segments[0])) {
    return null;
  }

  const shell = findPortalShell(config, segments[0]);
  if (!shell?.enabled) {
    return null;
  }

  const cultureId = shell.entryMode === 'redirect'
    ? resolvePortalDefaultCulture({}, enabledCultureIds, defaultCultureId)
    : resolvePortalDefaultCulture(shell, enabledCultureIds, defaultCultureId);
  if (!cultureId) {
    return null;
  }

  return buildPortalPath(cultureId, segments, pathname);
}
