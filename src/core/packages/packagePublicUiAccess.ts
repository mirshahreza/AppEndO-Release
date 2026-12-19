import fs from 'node:fs';
import path from 'node:path';
import type { PackageManifest } from './PackageManifestValidator';
import { validateManifest } from './PackageManifestValidator';
import {
  isPackageActivelyInstalled,
  readInstallState,
  readPackageIndex,
  resolvePackageStorageRoot,
} from './PackageFileStore';

function resolveStoragePath(relPath: string): string {
  return path.join(resolvePackageStorageRoot(), relPath.replace(/^\/+/, ''));
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function readInstalledPackageManifest(packageId: string): PackageManifest | null {
  const state = readInstallState(packageId);
  const version = state?.version?.trim();
  if (!version) return null;
  const pkg = readPackageIndex().packages.find((row) => row.id === packageId);
  const versionEntry = pkg?.versions.find((row) => row.version === version);
  const manifestPath = versionEntry?.manifestPath?.trim();
  if (!manifestPath) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolveStoragePath(manifestPath), 'utf8')) as unknown;
    const validation = validateManifest(parsed);
    return validation.valid ? validation.manifest ?? null : null;
  } catch {
    return null;
  }
}

/** Anonymous GET /api/packages/{id}/ui/:key — only when the installed manifest lists the component. */
export function isAnonymousPackageUiModule(packageId: string, componentKey: string): boolean {
  const id = packageId.trim();
  const key = normalizeKey(componentKey);
  if (!id || !key || !isPackageActivelyInstalled(id)) {
    return false;
  }
  const manifest = readInstalledPackageManifest(id);
  const listed = manifest?.capabilities?.public_ui_modules;
  if (!Array.isArray(listed)) {
    return false;
  }
  return listed.some((entry) => typeof entry === 'string' && normalizeKey(entry) === key);
}

const PACKAGE_UI_MODULE_API_PATH = /^\/packages\/([^/]+)\/ui\/([^/]+)\/?$/;

export function isAnonymousPackageUiApiPath(apiRelativePath: string): boolean {
  const match = PACKAGE_UI_MODULE_API_PATH.exec(apiRelativePath.trim());
  if (!match) return false;
  return isAnonymousPackageUiModule(
    decodeURIComponent(match[1]),
    decodeURIComponent(match[2]),
  );
}