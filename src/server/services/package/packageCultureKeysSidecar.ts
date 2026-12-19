import fs from 'fs';
import path from 'path';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../../../shared/api/contracts/platform/cultureTranslations';
import { atomicWriteText, packageDirs } from '../../../core/packages/PackageFileStore';

type CultureKeysSidecar = {
  schema: 'package-culture-keys';
  schemaVersion: '1.0.0';
  packageId: string;
  /** Keys put into the English master bundle. */
  keys: Record<string, string>;
  /** Keys put into other bundles (`ir`, `iq`, …), by bundle id. */
  bundles?: Record<string, Record<string, string>>;
  appliedAt: string;
};

function sidecarPath(packageId: string): string {
  return path.join(packageDirs.installed, `${packageId}.culture-keys.json`);
}

export function readSidecar(packageId: string): CultureKeysSidecar | null {
  return readSidecarFile(sidecarPath(packageId));
}

function readSidecarFile(filePath: string): CultureKeysSidecar | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CultureKeysSidecar;
    if (!parsed || parsed.schema !== 'package-culture-keys' || !parsed.keys || typeof parsed.keys !== 'object') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSidecar(record: CultureKeysSidecar): void {
  atomicWriteText(sidecarPath(record.packageId), `${JSON.stringify(record, null, 2)}\n`);
}

export function deleteSidecar(packageId: string): void {
  const filePath = sidecarPath(packageId);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

/**
 * Overlay package keys on one bundle: the English master `us` by default, or the bundle a
 * culture_keys entry names (`ir`, `iq`, …). Other bundles keep their own strings.
 */
export function overlayPackageCultureKeysOnBundles(
  bundles: Record<string, Record<string, string>>,
  keys: Record<string, string>,
  bundleId: string = MASTER_TRANSLATION_BUNDLE_ID,
): Record<string, Record<string, string>> {
  if (Object.keys(keys).length === 0) {
    return bundles;
  }
  const next: Record<string, Record<string, string>> = {};
  for (const [bundleId, bundle] of Object.entries(bundles)) {
    next[bundleId] = { ...bundle };
  }
  next[bundleId] = {
    ...(next[bundleId] ?? {}),
    ...keys,
  };
  return next;
}
