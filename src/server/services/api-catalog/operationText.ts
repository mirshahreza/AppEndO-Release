import { buildSeedCultureTranslationBundles } from '../platform/platformCultureTranslationsSeed';
import { mergeRepoProductCultureOverlays } from '../../../core/culture/cultureTranslationLayers';
import { getRepoProductCultureOverlays } from '../../../core/culture/repoProductCultureOverlays';
import type { PlatformCultureTranslationBundles } from '../../../shared/api/contracts/platform/cultureTranslations';
import type { OperationDefinition, OperationInlineTexts } from './operationRegistry';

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

/** Words (phrases, one per line) that mark a question about a number, and the filler around them, in every culture. */
export const countQuestionPhrases = (): { count: string[]; filler: string[] } => {
  const all = getBundles();
  const phrases = (key: string) => OPERATION_TEXT_CULTURES.flatMap((cultureId) => (all[cultureId]?.[key] ?? '').split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);
  return { count: phrases('apiCatalog.search.countWords'), filler: phrases('apiCatalog.search.fillerWords') };
};

type OperationTextSource = Pick<OperationDefinition, 'titleKey' | 'examplesKey' | 'texts'>;

const inlineText = (texts: OperationInlineTexts, cultureId: string, part: 'title' | 'examples'): string | undefined => (
  texts[cultureId as keyof OperationInlineTexts]?.[part]?.trim() || texts.us[part]?.trim() || undefined
);

/** The operation's title in the culture: its own text (runtime and package operations), else the culture packs. */
export const operationTitle = (operation: OperationTextSource, cultureId: string): string | undefined => (
  operation.texts ? inlineText(operation.texts, cultureId, 'title') : resolveOperationText(operation.titleKey, cultureId)
);

/** The operation's example prompts (one per line) in the culture. */
export const operationExamples = (operation: OperationTextSource, cultureId: string): string | undefined => (
  operation.texts ? inlineText(operation.texts, cultureId, 'examples') : resolveOperationText(operation.examplesKey, cultureId)
);

/** The title in every operation text culture, for cards that pick the user's culture (operations with their own texts). */
export const operationTitleTexts = (operation: OperationTextSource): Record<string, string> | undefined => {
  if (!operation.texts) return undefined;
  const titles: Record<string, string> = {};
  for (const cultureId of OPERATION_TEXT_CULTURES) {
    const title = inlineText(operation.texts, cultureId, 'title');
    if (title) titles[cultureId] = title;
  }
  return Object.keys(titles).length > 0 ? titles : undefined;
};

export const resetOperationTextForTests = (next?: PlatformCultureTranslationBundles): void => {
  bundles = next ?? null;
};
