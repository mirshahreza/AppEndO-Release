import type { DbEnrichmentKnowledgeLanguage } from '../../../shared/api/contracts/db-enrichment';
import { DEFAULT_BUILTIN_CULTURE_PACKS, type PlatformCulturePack } from '../../../shared/api/contracts/platform/cultures';
import { mergeTranslationBundle } from '../../../core/culture/CultureTranslationOverrides';
import { buildRepoDefinedCultureBundles } from '../../../core/culture/repoCultureBundles';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { getPlatformCulturesConfig } from '../../db/platformCultureSettingsStore';
import { getPlatformCultureTranslationsConfig } from '../../db/platformCultureTranslationsStore';

/**
 * #112 Phase 4 — the fixed words of an export (headings, column titles, notes) in the export's
 * language, from the platform culture bundles: the same `dbEnrichment.export.*` keys the app
 * shows, with the admin's own wording on top. English fills a key a culture does not have.
 */

export type ExportLabels = {
  language: DbEnrichmentKnowledgeLanguage;
  direction: 'ltr' | 'rtl';
  /** BCP 47 locale for dates and numbers. */
  locale: string;
  /** The text of a key with `{name}` placeholders filled. */
  t: (key: string, values?: Record<string, string | number>) => string;
};

let repoBundles: Record<string, Record<string, string>> | null = null;

const findPack = (language: DbEnrichmentKnowledgeLanguage): PlatformCulturePack => {
  let packs: PlatformCulturePack[] = DEFAULT_BUILTIN_CULTURE_PACKS;
  let enabled: string[] = [];
  try {
    const config = getPlatformCulturesConfig(SETTINGS_PATH);
    packs = config.packs.length > 0 ? config.packs : packs;
    enabled = config.enabledCulturePackIds;
  } catch {
    // Settings not readable (tests, a script): the built-in packs.
  }
  const matching = packs.filter((pack) => pack.language === language);
  return matching.find((pack) => enabled.includes(pack.id))
    ?? matching[0]
    ?? DEFAULT_BUILTIN_CULTURE_PACKS.find((pack) => pack.language === language)
    ?? DEFAULT_BUILTIN_CULTURE_PACKS[0];
};

const storedBundle = (bundleId: string): Record<string, string> => {
  try {
    return getPlatformCultureTranslationsConfig(SETTINGS_PATH).bundles[bundleId] ?? {};
  } catch {
    return {};
  }
};

export const fillLabel = (template: string, values?: Record<string, string | number>): string => (
  values ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match)) : template
);

export const loadExportLabels = (language: DbEnrichmentKnowledgeLanguage): ExportLabels => {
  repoBundles ??= buildRepoDefinedCultureBundles();
  const pack = findPack(language);
  const english = repoBundles.us ?? {};
  const bundle = mergeTranslationBundle(
    { ...english, ...(repoBundles[pack.translationBundleId] ?? {}), ...storedBundle(pack.translationBundleId) },
    pack.id,
  );
  return {
    language,
    direction: pack.direction,
    locale: pack.locale,
    t: (key, values) => fillLabel(bundle[key] ?? english[key] ?? key, values),
  };
};
