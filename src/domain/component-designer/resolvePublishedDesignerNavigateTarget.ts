import { getDefaultCulturePackId, getEnabledCulturePackIds } from '../../core/culture/CultureRegistry';
import { resolveCultureFromPathname } from '../../core/culture/CultureUrlResolver';
import { buildMountAbsolutePath } from '../../app/platform/platformConfigHelpers';
import {
  COMPONENT_ALONE_PORTAL_SEGMENT,
  STUDIO_PORTAL_SEGMENT,
} from '../../shared/api/contracts/platform/mountConstants';

const normalizeNavigateTarget = (target: string): string => target.trim();

/** Portal-relative target prefix: `~/orders/list` opens `orders/list` in the portal the user is in. */
export const PORTAL_RELATIVE_TARGET_PREFIX = '~/';

const splitPathSegments = (value: string): string[] => value.replace(/^\/+/, '').split('/').filter(Boolean);

/** `/iq/private-vertical/...` → base `/iq/private-vertical`, portal `private-vertical`; `/studio/...` → base `/studio`. */
export function resolveCurrentPortalBase(pathname: string): { base: string; portalSegment: string | null } {
  const enabledCultureIds = new Set(getEnabledCulturePackIds());
  const segments = splitPathSegments(pathname.split(/[?#]/)[0] ?? '');
  if (segments.length > 0 && enabledCultureIds.has(segments[0])) {
    const portalSegment = segments[1] ?? null;
    return {
      base: `/${segments[0]}/${portalSegment ?? STUDIO_PORTAL_SEGMENT}`,
      portalSegment,
    };
  }
  if (segments.length >= 2 && segments[0].length === 2) {
    // Mistyped / disabled culture prefix (`/ui/studio/...`): the portal is the second segment.
    return { base: `/${segments[0]}/${segments[1]}`, portalSegment: segments[1] };
  }
  const portalSegment = segments[0] ?? null;
  return { base: `/${portalSegment ?? STUDIO_PORTAL_SEGMENT}`, portalSegment };
}

const isProductPortalSegment = (segment: string | null): segment is string => (
  Boolean(segment)
  && segment !== STUDIO_PORTAL_SEGMENT
  && segment !== COMPONENT_ALONE_PORTAL_SEGMENT
);

/**
 * Portal scoping for published Designer navigation and links:
 * - `~/rest` resolves inside the current portal (`/iq/private-vertical/rest`, or `/iq/studio/rest` in Studio).
 * - Runtime guard: from a product portal (e.g. private-vertical), a `/studio/...` target never leaves the
 *   product; it is re-rooted to the same path inside the product portal.
 * Returns null when the target needs no portal scoping.
 */
export function resolveProductPortalScopedTarget(target: string, pathname: string): string | null {
  const normalized = normalizeNavigateTarget(target);
  if (normalized === '~' || normalized.startsWith(PORTAL_RELATIVE_TARGET_PREFIX)) {
    const { base } = resolveCurrentPortalBase(pathname);
    const rest = normalized.slice(1).replace(/^\/+/, '');
    return rest ? `${base}/${rest}` : base;
  }
  if (!normalized.startsWith('/')) {
    return null;
  }
  const { base, portalSegment } = resolveCurrentPortalBase(pathname);
  if (!isProductPortalSegment(portalSegment)) {
    return null;
  }
  const enabledCultureIds = new Set(getEnabledCulturePackIds());
  const targetSegments = splitPathSegments(normalized);
  const offset = targetSegments.length > 0 && enabledCultureIds.has(targetSegments[0]) ? 1 : 0;
  const head = (targetSegments[offset] ?? '').split(/[?#]/)[0];
  if (head !== STUDIO_PORTAL_SEGMENT) {
    return null;
  }
  const rest = normalized
    .replace(/^\/+/, '')
    .split('/')
    .slice(offset + 1)
    .join('/');
  const tail = targetSegments[offset]?.slice(STUDIO_PORTAL_SEGMENT.length) ?? '';
  if (!rest) {
    return `${base}${tail}`;
  }
  return `${base}/${rest}`;
}

/**
 * Published Designer pages emit mount-relative paths such as `/studio/orders/list`.
 * When the active URL is culture-prefixed (`/us/studio/...`), prepend the culture so
 * client-side navigation stays on the same mount instead of falling through to a bare
 * `/studio/*` host or an invalid segment like `/ux/studio/*`.
 */
export function resolvePublishedDesignerNavigateTarget(
  target: string,
  pathname: string,
  mountPathPrefix?: string | null,
): string {
  const normalized = normalizeNavigateTarget(target);
  const portalScoped = resolveProductPortalScopedTarget(normalized, pathname);
  if (portalScoped !== null) {
    return portalScoped;
  }
  if (!normalized.startsWith('/')) {
    return normalized;
  }

  const enabledCultureIds = new Set(getEnabledCulturePackIds());
  const targetSegments = normalized.replace(/^\/+/, '').split('/').filter(Boolean);
  if (targetSegments.length > 0 && enabledCultureIds.has(targetSegments[0])) {
    return normalized;
  }

  const pathnameSegments = pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  const pathnameCultureId = pathnameSegments.length > 0 && enabledCultureIds.has(pathnameSegments[0])
    ? pathnameSegments[0]
    : null;

  if (pathnameCultureId) {
    return buildMountAbsolutePath(`/${pathnameCultureId}`, normalized.replace(/^\/+/, ''));
  }

  if (
    pathnameSegments.length >= 2
    && pathnameSegments[1] === STUDIO_PORTAL_SEGMENT
    && pathnameSegments[0].length === 2
    && !enabledCultureIds.has(pathnameSegments[0])
  ) {
    return buildMountAbsolutePath(`/${getDefaultCulturePackId()}`, normalized.replace(/^\/+/, ''));
  }

  const studioRoot = `/${STUDIO_PORTAL_SEGMENT}`;
  if (normalized === studioRoot || normalized.startsWith(`${studioRoot}/`)) {
    return normalized;
  }

  if (mountPathPrefix?.trim()) {
    return buildMountAbsolutePath(mountPathPrefix.trim(), normalized.replace(/^\/+/, ''));
  }

  const { cultureId } = resolveCultureFromPathname(pathname);
  return buildMountAbsolutePath(`/${cultureId}`, normalized.replace(/^\/+/, ''));
}
