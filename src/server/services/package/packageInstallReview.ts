import crypto from 'node:crypto';
import fs from 'node:fs';
import { appendPackageEvent, readPackageIndex } from '../../../core/packages/PackageFileStore';
import type { AnyPackageManifest, PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { readPackageLibraries } from '../../../core/packages/developerLibraries';
import type { PackageInstallReview } from '../../../shared/api/contracts/package/artifactPreview';
import { readInstallStateV1 } from '../../domain/package-domain/installStateRepository';
import { parseManifestFile, resolveVersionForInstall } from '../../domain/package-domain/manifestRepository';
import { HttpError } from '../../errors/HttpError';
import { packageArtifactPath } from '../package-runtime/packageFiles.service';

/** What an admin has to see before a package that is not from the signed catalog runs here. */
export function describePackageInstallReview(
  manifest: AnyPackageManifest,
  artifact: { sha256: string; fromCatalog: boolean },
): PackageInstallReview {
  const capabilities = manifest.capabilities as Partial<PackageManifest['capabilities']>;
  return {
    sha256: artifact.sha256,
    fromCatalog: artifact.fromCatalog,
    serverCode: [
      ...(capabilities.server_modules ?? []).map((item) => item.entry),
      ...(capabilities.install_hooks ?? []).map((item) => item.entry),
    ],
    libraries: readPackageLibraries(manifest).map((item) => ({
      name: item.name,
      versionRange: item.versionRange ?? null,
      resolvedVersion: null,
    })),
    stdioServers: (capabilities.mcp_servers ?? [])
      .filter((item) => item.transport === 'stdio')
      .map((item) => [item.command ?? '', ...(item.args ?? [])].join(' ').trim()),
    dbScripts: [...new Set((capabilities.db_objects ?? []).flatMap((item) => (
      [item.installScript, item.seedScript, item.uninstallScript].filter((script): script is string => Boolean(script))
    )))],
    pageRoles: (capabilities.ui_routes ?? []).flatMap((item) => (
      item.allowRoles?.length ? [{ pageKey: item.pageKey, roles: item.allowRoles }] : []
    )),
  };
}

export function readStoredPackageReview(packageId: string, version?: string): PackageInstallReview | null {
  const selected = resolveVersionForInstall(packageId, version);
  if (!selected) return null;
  const stored = readPackageIndex().packages.find((item) => item.packageId === packageId)
    ?.versions.find((item) => item.version === selected.version);
  const manifest = parseManifestFile(selected.manifestPath);
  if (!stored || !manifest) return null;
  return describePackageInstallReview(manifest, {
    sha256: stored.artifactSha256,
    fromCatalog: Boolean(stored.catalogSha256),
  });
}

/**
 * Before an install asked for over the API (#327 P5): the ZIP on disk is still the one that was
 * uploaded, and an unsigned one is installed only when the caller names the sha256 it reviewed.
 */
export function assertPackageInstallReviewed(input: {
  packageId: string;
  version: unknown;
  reviewedSha256: unknown;
  actor: string;
}): void {
  const selected = resolveVersionForInstall(input.packageId, typeof input.version === 'string' ? input.version : undefined);
  // An unknown package gets its own "not found" answer from the installer.
  if (!selected) return;
  const { packageId } = input;
  const { version } = selected;
  const review = readStoredPackageReview(packageId, version);
  // A missing manifest is refused by the installer, which also records the failure.
  if (!review) return;

  const zipPath = packageArtifactPath(packageId, version);
  if (zipPath && crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex') !== review.sha256) {
    throw new HttpError(409, 'The stored package file is not the one that was uploaded. Delete this version and upload it again.', {
      code: 'package_file_changed',
    });
  }
  if (review.fromCatalog) return;
  // Repair puts back the same file that already runs here.
  const state = readInstallStateV1(packageId);
  if (state?.status === 'installed' && state.activeVersion === version) return;
  if (typeof input.reviewedSha256 !== 'string' || input.reviewedSha256.toLowerCase() !== review.sha256.toLowerCase()) {
    throw new HttpError(
      409,
      'This package is not from the signed catalog. Review what it brings, then send its sha256 as reviewedSha256.',
      { code: 'package_review_required', review },
    );
  }
  appendPackageEvent({
    type: 'package.install.unsigned_reviewed',
    packageId,
    version,
    actor: input.actor,
    payload: { ...review },
  });
}
