import { createHash } from 'crypto';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../../../shared/api/contracts/platform/cultureTranslations';
import { logger } from '../../../core/logging/Logger';
import { enabledSignature } from './packageServerModuleRuntime.service';
import { openPackageFiles, type PackageFiles } from './packageFiles.service';

/**
 * Translations an installed package ships: `culture/<bundleId>.json` in its runtime folder, each a flat map of
 * translation key to text (`appendo-platform pack` puts the package's `cultureDir` there). Enabled
 * packages' maps go on top of the platform bundle with the same id; for any other bundle, a package's
 * master (`us`) keys fill only keys the bundle lacks (#111).
 */
export type PackageCultureTranslations = {
  /** Changes when an enabled package or its artifact changes; '' when no package ships translations. */
  tag: string;
  bundles: Record<string, Record<string, string>>;
};

const CULTURE_ENTRY = /^culture\/([A-Za-z0-9_-]+)\.json$/;

let cache: { signature: string; value: PackageCultureTranslations } | null = null;

export function readCultureEntries(
  files: Pick<PackageFiles, 'list' | 'readText'>,
  packageId: string,
): Record<string, Record<string, string>> {
  const bundles: Record<string, Record<string, string>> = {};
  for (const entryName of files.list()) {
    const match = CULTURE_ENTRY.exec(entryName);
    if (!match) continue;
    const parsed = JSON.parse(files.readText(entryName) ?? 'null') as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${entryName} in ${packageId} is not a map of translation keys.`);
    }
    const bundle: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') bundle[key] = value;
    }
    bundles[match[1]] = bundle;
  }
  return bundles;
}

export function readPackageCultureTranslations(
  enabled: Map<string, string> = getEnabledInstalledVersionsMap(),
): PackageCultureTranslations {
  const signature = enabledSignature(enabled);
  if (cache?.signature === signature) return cache.value;

  const bundles: Record<string, Record<string, string>> = {};
  for (const [packageId, version] of [...enabled.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    try {
      const files = openPackageFiles(packageId, version);
      if (!files) continue;
      for (const [bundleId, bundle] of Object.entries(readCultureEntries(files, packageId))) {
        bundles[bundleId] = { ...(bundles[bundleId] ?? {}), ...bundle };
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('PackageCultureTranslations', `Could not read translations of ${packageId}@${version}: ${message}`, { packageId, version });
    }
  }
  const tag = Object.keys(bundles).length === 0
    ? ''
    : createHash('sha256').update(signature).digest('hex').slice(0, 12);
  const value = { tag, bundles };
  cache = { signature, value };
  return value;
}

export function packageCultureTranslationsTag(): string {
  return readPackageCultureTranslations().tag;
}

export function mergePackageCultureTranslations(
  bundleId: string,
  base: Record<string, string>,
  translations: PackageCultureTranslations = readPackageCultureTranslations(),
): Record<string, string> {
  const merged = { ...base };
  if (bundleId !== MASTER_TRANSLATION_BUNDLE_ID) {
    for (const [key, value] of Object.entries(translations.bundles[MASTER_TRANSLATION_BUNDLE_ID] ?? {})) {
      if (!(key in merged)) merged[key] = value;
    }
  }
  return Object.assign(merged, translations.bundles[bundleId] ?? {});
}

export function resetPackageCultureTranslationsForTests(): void {
  cache = null;
}
