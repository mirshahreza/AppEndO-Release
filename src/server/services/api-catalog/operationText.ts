import { buildSeedCultureTranslationBundles } from '../platform/platformCultureTranslationsSeed';
import { mergeRepoProductCultureOverlays } from '../../../core/culture/cultureTranslationLayers';
import { getRepoProductCultureOverlays } from '../../../core/culture/repoProductCultureOverlays';
import type { PlatformCultureTranslationBundles } from '../../../shared/api/contracts/platform/cultureTranslations';

/**
 * #321 — operation titles and example prompts come from the culture packs (en/fa/ar), so the card
 * and the search speak the user's language without any Persian in source.
 */
let bundles: PlatformCultureTranslationBundles | null = null;

const getBundles = (): PlatformCultureTranslationBundles => {
  if (!bundles) {
    // Product operation texts (e.g. optional-product's) live in that product's culture overlay, not in the base
    // packs, so apply the repo product overlays the same way the culture bundles do.
    const seed = buildSeedCultureTranslationBundles();
    const overlays = getRepoProductCultureOverlays();
    const merged: PlatformCultureTranslationBundles = { ...seed };
    for (const cultureId of OPERATION_TEXT_CULTURES) {
      merged[cultureId] = mergeRepoProductCultureOverlays(cultureId, seed[cultureId] ?? {}, overlays);
    }
    bundles = merged;
  }
  return bundles;
};

export const OPERATION_TEXT_CULTURES = ['us', 'ir', 'iq'] as const;

export const resolveOperationText = (key: string, cultureId: string): string | undefined => {
  const all = getBundles();
  return all[cultureId]?.[key] ?? all.us?.[key];
};

export const resetOperationTextForTests = (next?: PlatformCultureTranslationBundles): void => {
  bundles = next ?? null;
};
