import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { validatePackageApiCatalogDocument } from '../../../core/packages/packageApiCatalogSidecar';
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
import { operationRegistry, type OperationDefinition } from '../api-catalog/operationRegistry';
import { readPackageZipTextEntry } from '../package/packageWorkspaceAssetInstall.service';
import { isVerticalAppManifest, type AnyPackageManifest } from '../../../core/packages/PackageManifestValidator';

const PROTECTED_CATALOG_IDS = new Set<string>([
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  // private-vertical-product-exclude:start
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
  // private-vertical-product-exclude:end
]);

const readApiCatalogCapability = (
  manifest: AnyPackageManifest,
): { entry: string } | null => {
  const caps = manifest.capabilities as { api_catalog?: Array<{ entry: string }> };
  const entry = caps.api_catalog?.[0]?.entry?.trim();
  return entry ? { entry } : null;
};

const readDocument = (
  packageId: string,
  version: string,
  entry: string,
): ReturnType<typeof validatePackageApiCatalogDocument> => {
  const raw = readPackageZipTextEntry(packageId, version, entry);
  if (raw === null) {
    return { valid: false, errors: [`API catalog file "${entry}" is missing from the package artifact.`] };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return validatePackageApiCatalogDocument(packageId, parsed);
  } catch {
    return { valid: false, errors: [`API catalog file "${entry}" is not valid JSON.`] };
  }
};

const toOperations = (document: { operations: OperationDefinition[] }): OperationDefinition[] => (
  document.operations.map((operation) => ({ ...operation }))
);

export async function syncPackageApiCatalogFromInstall(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<{ ok: true } | { ok: false; error: string; details?: string[] }> {
  const capability = readApiCatalogCapability(manifest);
  if (!capability) {
    return { ok: true };
  }

  const validation = readDocument(packageId, version, capability.entry);
  if (!validation.valid) {
    return { ok: false, error: 'Invalid package API catalog document.', details: validation.errors };
  }

  const { catalog, operations } = validation.document;
  const slug = catalog.slug?.trim() || packageId;
  const ownerKind = catalog.ownerKind ?? 'system';

  await apiCatalogRepository.upsertPackageCatalog({
    packageId,
    slug,
    titleKey: catalog.titleKey,
    sourceKind: catalog.sourceKind,
    ownerKind,
  });
  operationRegistry.registerPackage(packageId, toOperations({ operations }));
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
    const capability = readApiCatalogCapability(manifest);
    if (!capability) continue;
    const validation = readDocument(packageId, version, capability.entry);
    if (!validation.valid) continue;
    const { catalog, operations } = validation.document;
    await apiCatalogRepository.upsertPackageCatalog({
      packageId,
      slug: catalog.slug?.trim() || packageId,
      titleKey: catalog.titleKey,
      sourceKind: catalog.sourceKind,
      ownerKind: catalog.ownerKind ?? 'system',
    });
    operationRegistry.registerPackage(packageId, toOperations({ operations }));
  }
}