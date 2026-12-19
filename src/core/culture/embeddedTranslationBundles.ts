import { BUILTIN_CULTURE_PACK_IDS } from '../../shared/api/contracts/platform/cultures';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../../shared/api/contracts/platform/cultureTranslations';
import { createTranslationRuntime } from './TranslationRuntime';
import { BUILTIN_TRANSLATION_MASTER_EN } from './translations/masterEn';

type PackageCultureMerge = (bundleId: string, base: Record<string, string>) => Record<string, string>;

/**
 * Built-in English catalog shipped with the login/shell chunk.
 * Product package strings load from `packageCultureOverlays` on demand.
 */
export const EMBEDDED_ENGLISH_BUNDLE: Readonly<Record<string, string>> = {
  ...BUILTIN_TRANSLATION_MASTER_EN,
};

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
  us: async () => mergeEmbeddedPackageCultureOverlay('us', { ...EMBEDDED_ENGLISH_BUNDLE }),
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
  const value = EMBEDDED_ENGLISH_BUNDLE[key];
  return value != null && value !== '' ? value : key;
}

export async function loadEmbeddedCultureBundle(bundleId: string): Promise<Record<string, string>> {
  const normalized = bundleId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
  const loader = embeddedCultureBundleLoaders[normalized];
  if (loader) {
    return loader();
  }

  if ((BUILTIN_CULTURE_PACK_IDS as readonly string[]).includes(normalized)) {
    return { ...EMBEDDED_ENGLISH_BUNDLE };
  }

  return { ...EMBEDDED_ENGLISH_BUNDLE };
}

export function createEmbeddedEnglishTranslationRuntime() {
  const bundle = { ...EMBEDDED_ENGLISH_BUNDLE };
  return createTranslationRuntime(bundle, bundle);
}

/** Sync bundle for public routes — merges shipped culture overlay before async pack load. */
export function createEmbeddedPublicCultureTranslationRuntime(cultureId: string) {
  const normalized = cultureId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
  const bundle = mergePackageCultureOverlay(normalized, { ...EMBEDDED_ENGLISH_BUNDLE });
  const fallback = normalized === MASTER_TRANSLATION_BUNDLE_ID
    ? bundle
    : { ...EMBEDDED_ENGLISH_BUNDLE };
  return createTranslationRuntime(bundle, fallback);
}
