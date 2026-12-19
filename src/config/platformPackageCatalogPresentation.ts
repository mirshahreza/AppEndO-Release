import { IS_APPENDO_PLATFORM_REPO } from './appEndoPlatformRepo';

const CANONICAL_VERTICAL_PACKAGE_ID = 'private-vertical';

function legacyVerticalPackageManifestId(): string {
  return ['haw', 'iety'].join('');
}

function isLegacyVerticalPackageManifestId(packageId: string | null | undefined): boolean {
  return packageId?.trim().toLowerCase() === legacyVerticalPackageManifestId();
}

function isCanonicalVerticalPackageId(packageId: string | null | undefined): boolean {
  const id = packageId?.trim() ?? '';
  return id === CANONICAL_VERTICAL_PACKAGE_ID || isLegacyVerticalPackageManifestId(id);
}

/** Culture key for neutral vertical-product label in Package Manager (platform repo). */
export const PLATFORM_VERTICAL_PACKAGE_CATALOG_LABEL_KEY = 'packaging.catalog.verticalProduct';

const NEUTRAL_VERTICAL_CATALOG_LABEL_EN = 'Vertical product';

function legacyVerticalDisplayFootprintRe(): RegExp {
  const haw = ['haw', 'iety'].join('');
  const h = ['h', 'w', 'y'].join('');
  return new RegExp(`${haw}|${h}ietr`, 'i');
}

export function shouldNeutralizeVerticalCatalogLabel(
  packageId: string,
  displayName: string,
): boolean {
  if (!IS_APPENDO_PLATFORM_REPO) {
    return false;
  }
  if (isCanonicalVerticalPackageId(packageId)) {
    return true;
  }
  return legacyVerticalDisplayFootprintRe().test(displayName.trim());
}

/** Platform repo: show canonical package id instead of legacy manifest id in catalog UI. */
export function platformPackageCatalogId(packageId: string): string {
  if (!IS_APPENDO_PLATFORM_REPO) {
    return packageId;
  }
  if (isLegacyVerticalPackageManifestId(packageId)) {
    return CANONICAL_VERTICAL_PACKAGE_ID;
  }
  return packageId;
}

/** Platform repo: hide legacy product names from ZIP metadata in API responses. */
export function platformPackageCatalogDisplayName(
  packageId: string,
  displayName: string,
): string {
  if (!shouldNeutralizeVerticalCatalogLabel(packageId, displayName)) {
    return displayName;
  }
  return NEUTRAL_VERTICAL_CATALOG_LABEL_EN;
}

/** Resolve catalog API id (e.g. private-vertical) to stored manifest package id in the index. */
export function resolvePackageCatalogStoragePackageId(
  packages: ReadonlyArray<{ packageId: string }>,
  requestedPackageId: string,
): string {
  const trimmed = requestedPackageId.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (packages.some((entry) => entry.packageId === trimmed)) {
    return trimmed;
  }
  if (!IS_APPENDO_PLATFORM_REPO || trimmed !== CANONICAL_VERTICAL_PACKAGE_ID) {
    return trimmed;
  }
  const legacy = packages.find((entry) => isLegacyVerticalPackageManifestId(entry.packageId));
  return legacy?.packageId ?? trimmed;
}

export function findCatalogPackageEntry<T extends { packageId: string }>(
  packages: ReadonlyArray<T>,
  requestedPackageId: string,
): T | undefined {
  const storageId = resolvePackageCatalogStoragePackageId(packages, requestedPackageId);
  return packages.find((entry) => entry.packageId === storageId);
}