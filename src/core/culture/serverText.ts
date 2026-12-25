import { lookupEmbeddedEnglish } from './embeddedTranslationBundles';
import { loadEnglishCatalog } from './englishCatalog';

/**
 * #203 — a text the server writes itself (a notification, a stopped run's answer), in a language of
 * the built-in culture packs. English when the language or the key has no translation.
 */
const packLoaders: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  fa: () => import('../system-extensions/culture-packs/ir/bundle.ts'),
  ar: () => import('../system-extensions/culture-packs/iq/bundle.ts'),
};

const template = async (key: string, language?: string): Promise<string> => {
  const loader = language ? packLoaders[language.trim().toLowerCase().split('-')[0]!] : undefined;
  if (loader) {
    try {
      const translated = (await loader()).default[key];
      if (translated?.trim()) return translated;
    } catch {
      // English below.
    }
  }
  await loadEnglishCatalog();
  return lookupEmbeddedEnglish(key);
};

/** `language`: `en`, `fa`, `ar`, or a locale such as `fa-IR`. `params` fill `{name}` in the text. */
export const serverText = async (key: string, language?: string, params: Record<string, string | number> = {}): Promise<string> => (
  // One pass: a value that itself holds `{...}` is left as it is.
  (await template(key, language)).replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : whole))
);
