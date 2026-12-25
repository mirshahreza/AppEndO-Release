import { MASTER_TRANSLATION_BUNDLE_ID } from '../../shared/api/contracts/platform/cultureTranslations';
import { createTranslationRuntime } from './TranslationRuntime';
import { loadEnglishCatalog, readEnglishCatalog } from './englishCatalog';

type PackageCultureMerge = (bundleId: string, base: Record<string, string>) => Record<string, string>;

let loadedPackageCultureMerge: PackageCultureMerge | null = null;
let packageCultureOverlayPromise: Promise<PackageCultureMerge> | null = null;

/** Separate chunk: package JSON overlays and dossier/member-list translation builders. */
export function ensurePackageCultureOverlays(): Promise<PackageCultureMerge> {
  if (!packageCultureOverlayPromise) {
    packageCultureOverlayPromise = import('./packageCultureOverlays').then(async (module) => {
      const merge = await module.loadMergePackageCultureOverlay();
      loadedPackageCultureMerge = merge;
      return merge;
    });
  }
  return packageCultureOverlayPromise;
}

/** Sync merge. Returns `base` until `ensurePackageCultureOverlays` has resolved. */
export function mergePackageCultureOverlay(
  bundleId: string,
  base: Record<string, string>,
): Record<string, string> {
  return loadedPackageCultureMerge
    ? loadedPackageCultureMerge(bundleId, base)
    : base;
}

const mergeEmbeddedPackageCultureOverlay = async (
  bundleId: string,
  base: Record<string, string>,
): Promise<Record<string, string>> => {
  const merge = await ensurePackageCultureOverlays();
  return merge(bundleId, base);
};

const embeddedCultureBundleLoaders: Record<string, () => Promise<Record<string, string>>> = {
  us: async () => mergeEmbeddedPackageCultureOverlay('us', { ...await loadEnglishCatalog() }),
  ir: async () => {
    const module = await import('../system-extensions/culture-packs/ir/bundle.ts');
    return mergeEmbeddedPackageCultureOverlay('ir', { ...module.default });
  },
  iq: async () => {
    const module = await import('../system-extensions/culture-packs/iq/bundle.ts');
    return mergeEmbeddedPackageCultureOverlay('iq', { ...module.default });
  },
};

export function lookupEmbeddedEnglish(key: string): string {
  const value = readEnglishCatalog()[key];
  return value != null && value !== '' ? value : key;
}

export async function loadEmbeddedCultureBundle(bundleId: string): Promise<Record<string, string>> {
  const normalized = bundleId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
  const loader = embeddedCultureBundleLoaders[normalized];
  if (loader) {
    return loader();
  }

  return { ...await loadEnglishCatalog() };
}

/** Sync bundle for public routes, from the texts that are already here, before the async pack load. */
export function createEmbeddedPublicCultureTranslationRuntime(cultureId: string) {
  const normalized = cultureId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
  const bundle = mergePackageCultureOverlay(normalized, { ...readEnglishCatalog() });
  const fallback = normalized === MASTER_TRANSLATION_BUNDLE_ID
    ? bundle
    : { ...readEnglishCatalog() };
  return createTranslationRuntime(bundle, fallback);
}
