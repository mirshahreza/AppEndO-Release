import { checkRequiredAppVersion } from '../../../core/packages/requiredAppVersion';
import { compareSemver } from '../../../shared/lib/semver';
import type { PackageCatalog } from '../../../shared/packages/packageCatalog';
import type { PackageUpdate, PlatformUpdate } from '../../../shared/api/contracts/package-updates/types';

export type InstalledPackageVersion = { packageId: string; version: string };

/** What an operator runs in the folder that has @appendo/platform installed; the server is stopped in between. */
const PLATFORM_UPDATE_COMMANDS = [
  'npm run update-platform',
  'npx appendo-platform db --settings settings.json',
];

export function computePlatformUpdate(
  catalog: PackageCatalog,
  currentVersion: string,
  runsFromPackage: boolean,
): PlatformUpdate | null {
  const latest = catalog.platform;
  if (!latest || compareSemver(latest.version, currentVersion) <= 0) return null;
  return {
    currentVersion,
    version: latest.version,
    releasedAt: latest.releasedAt,
    security: latest.security,
    notes: latest.notes ?? null,
    releaseUrl: latest.url,
    commands: runsFromPackage ? PLATFORM_UPDATE_COMMANDS : null,
  };
}

export function computePackageUpdates(
  catalog: PackageCatalog,
  installed: readonly InstalledPackageVersion[],
  platformVersion: string,
  catalogUrl: string,
): PackageUpdate[] {
  return installed.flatMap(({ packageId, version: currentVersion }) => {
    const listed = catalog.packages.find((item) => item.id === packageId);
    if (!listed) return [];
    // Newest first, as in the catalog.
    const newer = listed.versions.filter((item) => !item.withdrawn && compareSemver(item.version, currentVersion) > 0);
    const target = newer.find((item) => checkRequiredAppVersion(item.requiredAppVersion, platformVersion).ok);
    const newest = newer[0];
    const withdrawn = listed.versions.find((item) => item.version === currentVersion)?.withdrawn;
    if (!newest && !withdrawn) return [];
    const changes = target ? newer.slice(newer.indexOf(target)) : newer;
    return [{
      packageId,
      name: listed.name,
      currentVersion,
      version: target?.version ?? null,
      security: changes.some((item) => item.security),
      changes: changes.map(({ version, releasedAt, security, notes }) => ({ version, releasedAt, security, notes })),
      downloadUrl: target ? new URL(target.file, catalogUrl).toString() : null,
      needsPlatform: newest && newest !== target
        ? { version: newest.version, requiredAppVersion: newest.requiredAppVersion }
        : null,
      withdrawnReason: withdrawn?.reason ?? null,
    }];
  });
}
