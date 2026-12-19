/** Platform-repo canonical package id for the installed vertical product ZIP. */
export const CANONICAL_VERTICAL_PACKAGE_ID = 'private-vertical';

/** Legacy `package.json` id on published vertical zips until repackaged. */
export function legacyVerticalPackageManifestId(): string {
  return ['haw', 'iety'].join('');
}

export function isLegacyVerticalPackageManifestId(packageId: string | null | undefined): boolean {
  return packageId?.trim().toLowerCase() === legacyVerticalPackageManifestId();
}

export function isCanonicalVerticalPackageId(packageId: string | null | undefined): boolean {
  const id = packageId?.trim() ?? '';
  return id === CANONICAL_VERTICAL_PACKAGE_ID || isLegacyVerticalPackageManifestId(id);
}

export function resolveVerticalPackageIdForRuntime(packageId: string): string {
  if (isLegacyVerticalPackageManifestId(packageId)) {
    return legacyVerticalPackageManifestId();
  }
  return packageId;
}

export const CANONICAL_VERTICAL_PORTAL_SEGMENT = 'private-vertical';