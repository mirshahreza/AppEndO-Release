import { lookupEmbeddedEnglish } from '../../culture/embeddedTranslationBundles';

/**
 * #31 decision 28 — the assistant's polite answer when a budget is spent, in the run's language
 * (en / fa / ar from the built-in culture packs; English when the culture has no translation).
 */
export const AI_BUDGET_SPENT_TEXT_KEY = 'endo.budget.spent';

/** Built-in pack of each language: Persian (`ir`) and Arabic (`iq`); English is the master. */
const packLoaders: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  fa: () => import('../../system-extensions/culture-packs/ir/bundle.ts'),
  ar: () => import('../../system-extensions/culture-packs/iq/bundle.ts'),
};

/** `language` is the run culture's language (`en`, `fa`, `ar`, or a locale such as `fa-IR`). */
export const aiBudgetSpentReply = async (language?: string): Promise<string> => {
  const loader = language ? packLoaders[language.trim().toLowerCase().split('-')[0]!] : undefined;
  if (loader) {
    try {
      const translated = (await loader()).default[AI_BUDGET_SPENT_TEXT_KEY];
      if (translated?.trim()) return translated;
    } catch {
      // English below.
    }
  }
  return lookupEmbeddedEnglish(AI_BUDGET_SPENT_TEXT_KEY);
};
