import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { uploadPackageArtifact } from '../../src/core/packages/PackageArtifactService';
import { packageDirs, readPackageIndex } from '../../src/core/packages/PackageFileStore';
import { GIT_PACKAGE_ID, GIT_PACKAGE_VERSION } from '../../src/core/packages/gitPackage';
import { DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY } from '../../src/shared/api/contracts/package-manifest/types';
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { isPluginRuntimeEnabled } from '../../src/server/domain/package-domain/installStateRepository';
import { getDefaultPackageLifecycleCoordinator } from '../../src/server/services/package-runtime/packageLifecycle.service';
import { bootstrapPlatformSettingsCaches } from '../../src/server/services/settings/bootstrapPlatformSettings';
import { flushPlatformBlobWrites } from '../../src/server/services/settings/platformSettingsCache';
import { gitZipFileName, writeGitPackageZip } from './build-git-zip';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

const CORE_GIT_PAGE_MODULE = path.join(process.cwd(), 'workspace', 'platform-registry', 'page-modules', 'git.json');
const CORE_GIT_ROUTE_BINDING = path.join(process.cwd(), 'workspace', 'platform-registry', 'route-bindings', '11.json');

function isCoreOwnedRegistryFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) {
    return false;
  }
  try {
    const row = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      ownerPackageId?: string | null;
      ownerPluginId?: string | null;
    };
    return !row.ownerPackageId && !row.ownerPluginId;
  } catch {
    return false;
  }
}

/** Drop legacy core-owned git rows so the package can own pageKey `git`. */
function adoptLegacyCoreGitRegistryRows(): void {
  if (isCoreOwnedRegistryFile(CORE_GIT_PAGE_MODULE)) {
    fs.unlinkSync(CORE_GIT_PAGE_MODULE);
  }
  if (isCoreOwnedRegistryFile(CORE_GIT_ROUTE_BINDING)) {
    fs.unlinkSync(CORE_GIT_ROUTE_BINDING);
  }
}

function overwriteInstalledArtifact(buffer: Buffer): void {
  const index = readPackageIndex();
  const entry = index.packages.find((pkg) => pkg.packageId === GIT_PACKAGE_ID);
  const version = entry?.versions.find((item) => item.version === GIT_PACKAGE_VERSION)
    ?? entry?.versions.find((item) => item.version === entry.latestVersion);
  if (!version) {
    throw new Error(`No stored ${GIT_PACKAGE_ID} artifact to overwrite.`);
  }
  const artifactPath = path.join(packageDirs.root, version.artifactPath.replace(/\\/g, '/'));
  const manifestPath = path.join(packageDirs.root, version.manifestPath.replace(/\\/g, '/'));
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  fs.writeFileSync(artifactPath, buffer);
  const zip = new AdmZip(buffer);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, zip.readAsText('package.json'));
}

async function main(): Promise<void> {
  adoptLegacyCoreGitRegistryRows();

  await getControlPlaneSequelize().authenticate();
  await bootstrapPlatformSettingsCaches();
  const zipPath = writeGitPackageZip();
  const buffer = fs.readFileSync(zipPath);
  const lifecycle = getDefaultPackageLifecycleCoordinator();

  const upload = await uploadPackageArtifact(buffer, gitZipFileName(), 'admin');
  if (!upload.success && !/already exists/i.test(upload.error)) {
    throw new Error(upload.error);
  }
  if (!upload.success) {
    overwriteInstalledArtifact(buffer);
  }
  const version = upload.success ? upload.version : GIT_PACKAGE_VERSION;
  const alreadyInstalled = isPluginRuntimeEnabled(GIT_PACKAGE_ID);
  const result = alreadyInstalled
    ? await lifecycle.reinstall(GIT_PACKAGE_ID, 'admin', {
      version,
      overridePolicy: DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY,
      installOptionalRecords: false,
    })
    : await lifecycle.install(GIT_PACKAGE_ID, 'admin', {
      version,
      overridePolicy: DEFAULT_PACKAGE_INSTALL_OVERRIDE_POLICY,
      installOptionalRecords: false,
    });
  if (!result.success) {
    const details = result.details?.length ? `\n${result.details.join('\n')}` : '';
    throw new Error(`${result.error ?? 'Git workspace lifecycle failed.'}${details}`);
  }
  console.log(
    alreadyInstalled
      ? `Reinstalled ${GIT_PACKAGE_ID}@${version}`
      : `Installed ${GIT_PACKAGE_ID}@${version}`,
  );
}

void main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack || error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await flushPlatformBlobWrites();
    await closeControlPlaneSequelize();
  });