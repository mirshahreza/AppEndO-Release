/**
 * The built-in English catalog, kept out of the entry chunk (860 KB of text).
 *
 * The API's `us` bundle already holds every key of it, so English pages use that bundle. Other
 * pages load the catalog's own chunk once the page is up. Until then a lookup without a culture's
 * `t` reads the page's own bundle, never a raw key.
 */
type Catalog = Readonly<Record<string, string>>;

const EMPTY: Catalog = {};
let english: Catalog | null = null;
let pageBundle: Catalog | null = null;
let loading: Promise<Catalog> | null = null;
const listeners = new Set<() => void>();

/** English texts, or the page's own bundle while the English chunk is still on its way. */
export const readEnglishCatalog = (): Catalog => english ?? pageBundle ?? EMPTY;

export const isEnglishCatalogLoaded = (): boolean => english !== null;

/** False only before the first bundle of any culture arrived: every lookup would return its key. */
export const hasTranslationTexts = (): boolean => english !== null || pageBundle !== null;

export function setEnglishCatalog(catalog: Catalog): void {
  english = catalog;
  for (const listener of listeners) listener();
}

/** A bundle the server built. It has the English text for every key its culture lacks. */
export function offerServerBundle(bundleId: string, bundle: Catalog): void {
  if (bundleId === 'us') {
    setEnglishCatalog(bundle);
  } else {
    pageBundle = bundle;
  }
}

export function loadEnglishCatalog(): Promise<Catalog> {
  if (english) return Promise.resolve(english);
  loading ??= import('./translations/masterEn').then((module) => {
    if (!english) setEnglishCatalog(module.BUILTIN_TRANSLATION_MASTER_EN);
    return readEnglishCatalog();
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

export function subscribeEnglishCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const AFTER_FIRST_OPEN_MS = 3_000;

/** Fetches the English chunk after the first open, so it never competes with the page's own files. */
export function loadEnglishCatalogLater(): () => void {
  if (english || typeof window === 'undefined') return () => {};
  const timer = window.setTimeout(() => { void loadEnglishCatalog().catch(() => undefined); }, AFTER_FIRST_OPEN_MS);
  return () => window.clearTimeout(timer);
}
