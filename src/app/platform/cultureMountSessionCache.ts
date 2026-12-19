import type { PlatformMount } from '../../shared/api/contracts/platform/types';
import { STUDIO_PORTAL_SEGMENT, STUDIO_MOUNT_ID } from '../../shared/api/contracts/platform/mountConstants';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import type { CultureRouteResolutionOptions } from './platformConfigHelpers';
import {
  buildCultureRouteMount,
  getMountById,
  resolveCultureRouteMount,
} from './platformConfigHelpers';

const rememberedByMountId = new Map<string, PlatformMount>();
let rememberedCulturePackIds: readonly string[] = [];

export function rememberCulturePackIds(ids: readonly string[]): void {
  if (ids.length > 0) {
    rememberedCulturePackIds = ids;
  }
}

export function getRememberedCulturePackIds(): readonly string[] {
  return rememberedCulturePackIds;
}

function pathnameUsesCultureMountPrefix(pathname: string, cultureId: string): boolean {
  const normalized = cultureId.trim();
  if (!normalized) {
    return false;
  }
  const base = `/${normalized}`;
  const path = pathname.trim() || '/';
  return path === base || path.startsWith(`${base}/`);
}

function synthesizeCultureMountFromStudio(
  config: PlatformRuntimeConfig,
  cultureId: string,
): PlatformMount | undefined {
  const studioMount = config.mounts.find((mount) => mount.id === STUDIO_MOUNT_ID);
  if (!studioMount?.enabled) {
    return undefined;
  }
  return {
    ...studioMount,
    id: cultureId,
    pathPrefix: `/${cultureId}`,
    name: cultureId,
    cultureId,
    designerRoutePropagation: 'auto',
    defaultRoute: `/${cultureId}/${STUDIO_PORTAL_SEGMENT}`,
    experienceConfig: undefined,
  };
}

/** Never return disabled for a culture URL the operator already reached (e.g. /iq/<portal>/…). */
export function resolveExperienceCultureMount(
  config: PlatformRuntimeConfig,
  mountId: string,
  pathname: string,
  options?: CultureRouteResolutionOptions,
): PlatformMount | undefined {
  const trimmed = mountId.trim();
  const resolved =
    resolveCultureRouteMount(config, trimmed, options)
    ?? getMountById(config, trimmed, options);
  if (resolved?.enabled && resolved.pathPrefix?.trim()) {
    return resolved;
  }
  const fromBuilder = buildCultureRouteMount(config, trimmed, options);
  if (fromBuilder?.enabled && fromBuilder.pathPrefix?.trim()) {
    return fromBuilder;
  }
  if (pathnameUsesCultureMountPrefix(pathname, trimmed)) {
    const cultureAllowed =
      options?.enabledCulturePackIds?.includes(trimmed)
      || getRememberedCulturePackIds().includes(trimmed)
      || Boolean(getRememberedCultureMount(trimmed));
    if (cultureAllowed) {
      return synthesizeCultureMountFromStudio(config, trimmed)
        ?? getRememberedCultureMount(trimmed);
    }
  }
  return resolved;
}

/** Survives ExperienceHost remounts when platform runtime version bumps on refetch. */
export function rememberResolvedCultureMount(mount: PlatformMount): void {
  const id = mount.id.trim();
  if (!id || !mount.enabled || !mount.pathPrefix?.trim()) {
    return;
  }
  rememberedByMountId.set(id, mount);
}

export function getRememberedCultureMount(mountId: string): PlatformMount | undefined {
  const id = mountId.trim();
  if (!id) {
    return undefined;
  }
  return rememberedByMountId.get(id);
}

function resetCultureMountSessionCacheForTests(): void {
  rememberedByMountId.clear();
  rememberedCulturePackIds = [];
}