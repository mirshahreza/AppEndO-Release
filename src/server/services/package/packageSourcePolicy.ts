import { readPackageIndex } from '../../../core/packages/PackageFileStore';
import { resolveVersionForInstall } from '../../domain/package-domain/manifestRepository';
import { HttpError } from '../../errors/HttpError';
import { activeNodeHasFeature } from '../node/activeNode';

/**
 * A package runs code on the server. A node without the building tools (issue #316) therefore takes
 * from the panel only the files of the signed package catalog. Whoever runs the server can allow the
 * others there; the panel cannot. Scripts on the server do not pass here.
 */
const unsignedAllowedOnServer = (): boolean => process.env.APPENDO_ALLOW_UNSIGNED_PACKAGES?.trim() === '1';

export const assertPackageSourceAllowed = (catalogSha256: string | null | undefined): void => {
  if (catalogSha256 || activeNodeHasFeature('development') || unsignedAllowedOnServer()) return;
  throw new HttpError(
    403,
    'This node installs only packages from the signed package catalog. To allow this file, set '
    + 'APPENDO_ALLOW_UNSIGNED_PACKAGES=1 on the server and restart it.',
    { code: 'unsigned_package_refused' },
  );
};

/** The same rule for a version that is already in the package storage. */
export const assertStoredPackageAllowed = (packageId: string, version: unknown): void => {
  const selected = resolveVersionForInstall(packageId, typeof version === 'string' ? version : undefined);
  // An unknown package or version gets its own "not found" answer from the installer.
  if (!selected) return;
  const stored = readPackageIndex().packages.find((item) => item.packageId === packageId)
    ?.versions.find((item) => item.version === selected.version);
  assertPackageSourceAllowed(stored?.catalogSha256);
};
