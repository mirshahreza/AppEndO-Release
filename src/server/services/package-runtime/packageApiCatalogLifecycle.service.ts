import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import {
  checkPackageApiCatalogDescriptions,
  loadPackageApiCatalog,
} from '../../../core/packages/packageApiCatalogDescriptions';
import { parseManifestFile, resolveVersionForInstall } from '../../domain/package-domain/manifestRepository';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import {
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  // private-vertical-product-exclude:start
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
  // private-vertical-product-exclude:end
} from '../../../shared/api/contracts/api-catalog/types';
import { operationRegistry } from '../api-catalog/operationRegistry';
import { readPackageZipTextEntry } from '../package/packageWorkspaceAssetInstall.service';
import { isVerticalAppManifest, type AnyPackageManifest } from '../../../core/packages/PackageManifestValidator';

const PROTECTED_CATALOG_IDS = new Set<string>([
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  // private-vertical-product-exclude:start
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
  // private-vertical-product-exclude:end
]);

const zipEntryReader = (packageId: string, version: string) => (
  (entry: string): string | null => readPackageZipTextEntry(packageId, version, entry)
);

/**
 * #31 Phase 2 (decision 13) — refuses a package whose operations fall short of the description bar,
 * with the texts the package ships. Install and reinstall run it before anything changes.
 */
export function checkPackageApiCatalogBeforeInstall(
  packageId: string,
  version: string,
  manifest: AnyPackageManifest,
): ReturnType<typeof checkPackageApiCatalogDescriptions> {
  if (isVerticalAppManifest(manifest)) return { ok: true };
  return checkPackageApiCatalogDescriptions(packageId, manifest as PackageManifest, zipEntryReader(packageId, version));
}

const registerCatalog = async (
  packageId: string,
  loaded: Extract<NonNullable<ReturnType<typeof loadPackageApiCatalog>>, { ok: true }>,
): Promise<void> => {
  const { catalog, operations } = loaded;
  await apiCatalogRepository.upsertPackageCatalog({
    packageId,
    slug: catalog.slug?.trim() || packageId,
    titleKey: catalog.titleKey,
    sourceKind: catalog.sourceKind,
    ownerKind: catalog.ownerKind ?? 'system',
  });
  operationRegistry.registerPackage(packageId, operations.map((operation) => ({ ...operation })));
};

export async function syncPackageApiCatalogFromInstall(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<{ ok: true } | { ok: false; error: string; details?: string[] }> {
  const check = checkPackageApiCatalogDescriptions(packageId, manifest, zipEntryReader(packageId, version));
  if (!check.ok) return check;
  const loaded = loadPackageApiCatalog(packageId, manifest, zipEntryReader(packageId, version));
  if (!loaded) return { ok: true };
  if (!loaded.ok) return loaded;
  await registerCatalog(packageId, loaded);
  return { ok: true };
}

export async function removePackageApiCatalog(packageId: string): Promise<void> {
  operationRegistry.unregisterPackage(packageId);
  if (!PROTECTED_CATALOG_IDS.has(packageId)) {
    await apiCatalogRepository.deletePackageCatalog(packageId);
  }
}

/** Reload every enabled package that ships api_catalog (install, enable, cache invalidation). */
export async function reloadAllInstalledPackageApiCatalogOperations(): Promise<void> {
  operationRegistry.clearPackageOperations();
  const enabled = getEnabledInstalledVersionsMap();
  for (const [packageId, version] of enabled.entries()) {
    const selection = resolveVersionForInstall(packageId, version);
    if (!selection) continue;
    const manifest = parseManifestFile(selection.manifestPath);
    if (!manifest || isVerticalAppManifest(manifest)) continue;
    // Already installed: register what it ships even if it predates the description bar.
    const loaded = loadPackageApiCatalog(packageId, manifest, zipEntryReader(packageId, version));
    if (!loaded?.ok) continue;
    await registerCatalog(packageId, loaded);
  }
}