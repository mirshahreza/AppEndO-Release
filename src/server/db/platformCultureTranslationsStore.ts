import { createHash } from 'node:crypto';
import { readSettingsObject, writeSettingsObject } from '../config/settingsFile';
import { readPlatformBlob, writePlatformBlob } from '../services/settings/platformSettingsStore';
import { toCanonicalJsonText } from '../../shared/lib/canonicalJson';
import {
  normalizePlatformCultureTranslationsConfig,
  type PlatformCultureTranslationsConfig,
} from '../../core/culture/CultureTranslationOverrides';
import { syncStoredCultureBundlesFromRepo } from '../../core/culture/cultureTranslationLayers';
import { buildRepoDefinedCultureBundles } from '../../core/culture/repoCultureBundles';

const PLATFORM_CULTURE_TRANSLATIONS_SETTINGS_KEY = 'platformCultureTranslations';

/** Order-independent fingerprint. JSON.stringify key order was rewriting the 1.4 MB row. */
const cultureTranslationsContentFingerprint = (
  config: PlatformCultureTranslationsConfig,
): string => {
  const normalized = normalizePlatformCultureTranslationsConfig(config);
  return createHash('sha256').update(toCanonicalJsonText({
    bundles: normalized.bundles,
    cultureOverrides: normalized.cultureOverrides,
  }), 'utf8').digest('hex');
};

export const getPlatformCultureTranslationsConfigFromFile = (
  settingsPath: string,
): PlatformCultureTranslationsConfig => {
  const settings = readSettingsObject(settingsPath);
  return normalizePlatformCultureTranslationsConfig(settings[PLATFORM_CULTURE_TRANSLATIONS_SETTINGS_KEY]);
};

const savePlatformCultureTranslationsConfigToFile = (
  settingsPath: string,
  config: PlatformCultureTranslationsConfig,
): PlatformCultureTranslationsConfig => {
  const normalized = normalizePlatformCultureTranslationsConfig(config);
  const settings = readSettingsObject(settingsPath);
  settings[PLATFORM_CULTURE_TRANSLATIONS_SETTINGS_KEY] = normalized;
  writeSettingsObject(settingsPath, settings);
  return normalized;
};

export const getPlatformCultureTranslationsConfig = (
  settingsPath: string,
): PlatformCultureTranslationsConfig => readPlatformBlob(
  settingsPath,
  'platformCultureTranslations',
  getPlatformCultureTranslationsConfigFromFile,
  (raw) => normalizePlatformCultureTranslationsConfig(raw),
);

export const savePlatformCultureTranslationsConfig = (
  settingsPath: string,
  config: PlatformCultureTranslationsConfig,
): PlatformCultureTranslationsConfig => {
  const normalized = normalizePlatformCultureTranslationsConfig(config);
  return writePlatformBlob(
    settingsPath,
    'platformCultureTranslations',
    normalized as unknown as Record<string, unknown>,
    savePlatformCultureTranslationsConfigToFile,
  ) as unknown as PlatformCultureTranslationsConfig;
};

export const ensurePlatformCultureTranslationsSettings = (
  settingsPath: string,
): PlatformCultureTranslationsConfig => {
  const current = getPlatformCultureTranslationsConfig(settingsPath);
  // Repo-defined keys (base pack + product overlays) replace stored values; other stored keys stay.
  // Admin cultureOverrides are never touched here.
  const mergedBundles = syncStoredCultureBundlesFromRepo(
    current.bundles,
    buildRepoDefinedCultureBundles(),
  );
  const next = normalizePlatformCultureTranslationsConfig({
    revision: current.revision > 0 ? current.revision : 1,
    bundles: mergedBundles,
    cultureOverrides: current.cultureOverrides,
  });
  if (cultureTranslationsContentFingerprint(next) === cultureTranslationsContentFingerprint(current)) {
    return current;
  }

  return savePlatformCultureTranslationsConfig(settingsPath, {
    ...next,
    revision: current.revision > 0 ? current.revision + 1 : 1,
  });
};
