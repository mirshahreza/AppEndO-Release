import { cacheManager } from '../../../core/cache/CacheManager';
import { logger } from '../../../core/logging/Logger';
import {
  buildPlatformCacheKey,
  ROLE_ATTRIBUTES_CACHE_PREFIX,
  ROLES_CATALOG_CACHE_KEY,
} from '../../../shared/lib/cacheKeyFormat';
import { listRoleRows } from '../../domain/users/roleRepository';
import {
  listAllRoleAttributeRowsByRoleName,
  listRoleAttributeRows,
  type SettingsAttributeWithValueRow,
} from '../../domain/attributes/valueRepository';
import { normalizeRoleName } from '../../domain/users/roleUtils';

export { ROLE_ATTRIBUTES_CACHE_PREFIX, ROLES_CATALOG_CACHE_KEY };
const ROLE_ATTRIBUTES_TTL_SECONDS = 86_400;

type CachedRoleAttributes = SettingsAttributeWithValueRow[];

type CachedRoleCatalogRow = Awaited<ReturnType<typeof listRoleRows>>[number];

export type CachedRoleWithAttributes = CachedRoleCatalogRow & {
  attributes: CachedRoleAttributes;
};

export const roleAttributesCacheKey = (roleName: string): string =>
  buildPlatformCacheKey('role', 'attrs', normalizeRoleName(roleName));

async function getCachedRoleAttributes(roleName: string): Promise<CachedRoleAttributes | null> {
  return cacheManager.get<CachedRoleAttributes>(roleAttributesCacheKey(roleName));
}

async function setCachedRoleAttributes(
  roleName: string,
  rows: CachedRoleAttributes,
): Promise<void> {
  await cacheManager.set(roleAttributesCacheKey(roleName), rows, ROLE_ATTRIBUTES_TTL_SECONDS);
}

async function getCachedRolesCatalog(): Promise<CachedRoleWithAttributes[] | null> {
  return cacheManager.get<CachedRoleWithAttributes[]>(ROLES_CATALOG_CACHE_KEY);
}

async function setCachedRolesCatalog(catalog: CachedRoleWithAttributes[]): Promise<void> {
  await cacheManager.set(ROLES_CATALOG_CACHE_KEY, catalog, ROLE_ATTRIBUTES_TTL_SECONDS);
}

export async function invalidateRoleAttributes(roleName: string): Promise<void> {
  await cacheManager.invalidate(roleAttributesCacheKey(roleName));
}

export async function invalidateAllRoleAttributes(): Promise<void> {
  await cacheManager.invalidate(ROLES_CATALOG_CACHE_KEY);
  await cacheManager.invalidateByPrefix(ROLE_ATTRIBUTES_CACHE_PREFIX);
}

async function patchCatalogRoleAttributes(
  roleName: string,
  rows: CachedRoleAttributes,
): Promise<void> {
  const catalog = await getCachedRolesCatalog();
  if (!catalog) {
    return;
  }

  const normalized = normalizeRoleName(roleName);
  const index = catalog.findIndex((entry) => normalizeRoleName(entry.name) === normalized);
  if (index < 0) {
    return;
  }

  catalog[index] = { ...catalog[index], attributes: rows };
  await setCachedRolesCatalog(catalog);
}

let catalogRefreshInflight: Promise<CachedRoleWithAttributes[]> | null = null;

export async function refreshRolesCatalogCache(): Promise<CachedRoleWithAttributes[]> {
  if (catalogRefreshInflight) {
    return catalogRefreshInflight;
  }

  catalogRefreshInflight = (async () => {
    const [roles, attributesByRole] = await Promise.all([
      listRoleRows(),
      listAllRoleAttributeRowsByRoleName(),
    ]);

    const catalog: CachedRoleWithAttributes[] = roles.map((role) => ({
      ...role,
      attributes: attributesByRole.get(role.name) ?? [],
    }));

    await setCachedRolesCatalog(catalog);
    await Promise.all(
      catalog.map((role) => setCachedRoleAttributes(role.name, role.attributes)),
    );

    return catalog;
  })().finally(() => {
    catalogRefreshInflight = null;
  });

  return catalogRefreshInflight;
}

/** @deprecated Prefer {@link refreshRolesCatalogCache}; kept for existing call sites. */
export const preloadAllRoleAttributesCache = refreshRolesCatalogCache;

export async function getCachedRoleListRows(): Promise<CachedRoleCatalogRow[]> {
  const catalog = await getCachedRolesCatalog();
  if (catalog) {
    return catalog.map(({ attributes: _attributes, ...role }) => role);
  }

  const refreshed = await refreshRolesCatalogCache();
  return refreshed.map(({ attributes: _attributes, ...role }) => role);
}

export async function getCachedRoleById(
  roleId: number,
): Promise<CachedRoleCatalogRow | undefined> {
  const catalog = await getCachedRolesCatalog() ?? await refreshRolesCatalogCache();
  return catalog.find((role) => role.id === roleId);
}

export async function refreshRoleAttributesCache(roleName: string): Promise<CachedRoleAttributes> {
  const rows = await listRoleAttributeRows(roleName);
  await setCachedRoleAttributes(roleName, rows);
  await patchCatalogRoleAttributes(roleName, rows);
  return rows;
}

export async function getRoleAttributeRows(roleName: string): Promise<CachedRoleAttributes> {
  const cached = await getCachedRoleAttributes(roleName);
  if (cached) {
    return cached;
  }

  return refreshRoleAttributesCache(roleName);
}

let backgroundWarmPromise: Promise<void> | null = null;

/** No-op when the startup catalog warm already ran. */
export function warmRoleAttributesCacheInBackground(): void {
  if (backgroundWarmPromise) {
    return;
  }

  backgroundWarmPromise = (async () => {
    try {
      if (await getCachedRolesCatalog()) {
        return;
      }
      await refreshRolesCatalogCache();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('Server', `Role attribute cache background warm failed: ${message}`);
    }
  })().finally(() => {
    backgroundWarmPromise = null;
  });
}