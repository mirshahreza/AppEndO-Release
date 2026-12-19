/**
 * Installs a vertical-product ZIP from a local path (legacy manifest id from installed package).
 * Set VERTICAL_PRODUCT_ZIP to override; auto-picks the newest under AppEndO built staging when unset.
 *
 * Run: npx tsx --import ./scripts/tsx-css-register.mjs scripts/dev/install-vertical-product-package.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { uploadPackageArtifact } from '../../src/core/packages/PackageArtifactService';
import { packageDirs, readPackageIndex } from '../../src/core/packages/PackageFileStore';
import { DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY } from '../../src/shared/api/contracts/package-manifest/types';
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { isPluginRuntimeEnabled } from '../../src/server/domain/package-domain/installStateRepository';
import { getDefaultPackageLifecycleCoordinator } from '../../src/server/services/package-runtime/packageLifecycle.service';
import { bootstrapPlatformSettingsCaches } from '../../src/server/services/settings/bootstrapPlatformSettings';
import { legacyVerticalPackageManifestId } from '../../src/config/verticalPackageRuntime';
import { validateManifest } from '../../src/core/packages/PackageManifestValidator';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

function resolveZipPath(): string {
  const fromEnv = process.env.VERTICAL_PRODUCT_ZIP?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) {
    return fromEnv;
  }
  const stagingRoot = path.resolve(process.cwd(), '..', 'AppEndO', '.appendo-vertical-product-built-staging');
  if (!fs.existsSync(stagingRoot)) {
    throw new Error('Set VERTICAL_PRODUCT_ZIP to a vertical-product package zip.');
  }
  const candidates: string[] = [];
  for (const versionDir of fs.readdirSync(stagingRoot, { withFileTypes: true })) {
    if (!versionDir.isDirectory()) continue;
    const packagesDir = path.join(stagingRoot, versionDir.name, 'packages');
    if (!fs.existsSync(packagesDir)) continue;
    for (const file of fs.readdirSync(packagesDir)) {
      if (file.endsWith('.zip')) {
        candidates.push(path.join(packagesDir, file));
      }
    }
  }
  if (candidates.length === 0) {
    throw new Error('No vertical zip under AppEndO built staging; set VERTICAL_PRODUCT_ZIP.');
  }
  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return candidates[0]!;
}

function overwriteArtifact(packageId: string, version: string, buffer: Buffer): void {
  const index = readPackageIndex();
  const entry = index.packages.find((pkg) => pkg.packageId === packageId);
  const versionEntry = entry?.versions.find((item) => item.version === version)
    ?? entry?.versions.find((item) => item.version === entry.latestVersion);
  if (!versionEntry) {
    throw new Error(`No stored artifact slot for ${packageId}@${version}`);
  }
  const artifactPath = path.join(packageDirs.root, versionEntry.artifactPath.replace(/\\/g, '/'));
  const manifestPath = path.join(packageDirs.root, versionEntry.manifestPath.replace(/\\/g, '/'));
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  fs.writeFileSync(artifactPath, buffer);
  const zip = new AdmZip(buffer);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, zip.readAsText('package.json'));
}

async function main(): Promise<void> {
  process.env.PACKAGE_AUTO_DEPLOY = 'true';
  const zipPath = resolveZipPath();
  const buffer = fs.readFileSync(zipPath);
  const rawManifest = JSON.parse(new AdmZip(buffer).readAsText('package.json'));
  const validated = validateManifest(rawManifest);
  if (!validated.valid || !validated.manifest) {
    throw new Error(validated.errors?.join('; ') ?? 'Invalid package manifest');
  }
  const manifest = validated.manifest;
  const packageId = manifest.id ?? legacyVerticalPackageManifestId();

  await getControlPlaneSequelize().authenticate();
  await bootstrapPlatformSettingsCaches();

  const lifecycle = getDefaultPackageLifecycleCoordinator();
  const upload = await uploadPackageArtifact(buffer, path.basename(zipPath), 'dev-install-vertical-product');
  if (!upload.success && !/already exists/i.test(upload.error)) {
    throw new Error(upload.error);
  }
  if (!upload.success) {
    overwriteArtifact(packageId, manifest?.version ?? '0.0.0', buffer);
  }
  const version = upload.success ? upload.version : (manifest?.version ?? '0.0.0');
  const already = isPluginRuntimeEnabled(packageId);
  const result = already
    ? await lifecycle.reinstall(packageId, 'dev-install-vertical-product', {
      version,
      overridePolicy: DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY,
      installOptionalRecords: false,
    })
    : await lifecycle.install(packageId, 'dev-install-vertical-product', {
      version,
      overridePolicy: DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY,
      installOptionalRecords: false,
    });
  if (!result.success) {
    const details = result.details?.length ? `\n${result.details.join('\n')}` : '';
    throw new Error(`${result.error ?? 'Install failed'}${details}`);
  }

  console.log(`Installed ${packageId}@${version} from ${zipPath}`);
}

main()
  .then(() => closeControlPlaneSequelize())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });