import { BUILTIN_CULTURE_PACK_IDS } from '../../shared/api/contracts/platform/cultures';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../../shared/api/contracts/platform/cultureTranslations';
import type { PlatformCultureTranslationBundleResponse } from '../../shared/api/contracts/platform/cultureTranslations';
import { takeFirstRequest } from '../../shared/api/firstRequests';
import { loadEnglishCatalog, offerServerBundle } from './englishCatalog';
import { getCulturePackageTranslationsTag, getCultureTranslationOverridesRevision } from './CultureTranslationOverrides';
import {
  ensurePackageCultureOverlays,
  loadEmbeddedCultureBundle,
  mergePackageCultureOverlay,
} from './embeddedTranslationBundles';

type LoadedBundle = {
  bundle: Record<string, string>;
  /** What the server said it built the bundle from. Null for the embedded fallback. */
  source: { revision: number; packagesTag: string } | null;
};

const bundleCache = new Map<string, LoadedBundle>();
const bundleLoadPromises = new Map<string, Promise<LoadedBundle>>();
let cachedRevision = 0;
let cachedPackagesTag = '';

function listBuiltinTranslationBundleIds(): string[] {
  return [...BUILTIN_CULTURE_PACK_IDS];
}

function normalizeBundleId(bundleId: string): string {
  const normalized = bundleId.trim();
  if (listBuiltinTranslationBundleIds().includes(normalized)) {
    return normalized;
  }
  return MASTER_TRANSLATION_BUNDLE_ID;
}

function invalidateClientBundleCacheIfRevisionChanged(): void {
  const revision = getCultureTranslationOverridesRevision();
  const packagesTag = getCulturePackageTranslationsTag();
  if (revision === cachedRevision && packagesTag === cachedPackagesTag) {
    return;
  }

  cachedRevision = revision;
  cachedPackagesTag = packagesTag;
  // First paint asks for the bundle before boot names the revision. When the server built it from
  // that same revision, it is the current bundle: downloading it again would only delay the page.
  for (const [bundleId, loaded] of bundleCache) {
    if (!isCurrentBundle(loaded)) {
      bundleCache.delete(bundleId);
    }
  }
}

function isCurrentBundle(loaded: LoadedBundle): boolean {
  return loaded.source?.revision === cachedRevision && loaded.source.packagesTag === cachedPackagesTag;
}

const requestInit: RequestInit = { method: 'GET', credentials: 'include' };

async function readBundleResponse(bundleId: string, response: Response): Promise<LoadedBundle> {
  const data = await response.json().catch(() => null) as PlatformCultureTranslationBundleResponse | null;
  if (!response.ok || data?.success !== true || !data.bundle) {
    throw new Error(`Failed to load culture translation bundle "${bundleId}".`);
  }
  return { bundle: data.bundle, source: { revision: data.revision, packagesTag: data.packagesTag ?? '' } };
}

/** The bundle the page's head asked for, unless boot has named a newer one since. */
async function readFirstBundle(
  bundleId: string,
  started: Promise<Response>,
  isWanted: (loaded: LoadedBundle) => boolean,
): Promise<LoadedBundle | null> {
  try {
    const loaded = await readBundleResponse(bundleId, await started);
    return isWanted(loaded) ? loaded : null;
  } catch {
    return null;
  }
}

async function fetchTranslationBundleFromApi(bundleId: string): Promise<LoadedBundle> {
  const revision = getCultureTranslationOverridesRevision();
  const packagesTag = getCulturePackageTranslationsTag();
  const query = [
    revision > 0 ? `revision=${revision}` : '',
    packagesTag ? `packages=${encodeURIComponent(packagesTag)}` : '',
  ].filter(Boolean).join('&');
  const path = `/api/platform/culture-translations/bundle/${encodeURIComponent(bundleId)}`;
  const started = takeFirstRequest(path);
  const first = started && await readFirstBundle(bundleId, started, ({ source }) => (
    !query || (source?.revision === revision && source.packagesTag === packagesTag)
  ));
  const loaded = first || await readBundleResponse(bundleId, await globalThis.fetch(query ? `${path}?${query}` : path, requestInit));

  const normalized = normalizeBundleId(bundleId);
  await ensurePackageCultureOverlays();
  const bundle = mergePackageCultureOverlay(normalized, loaded.bundle);
  offerServerBundle(normalized, bundle);
  return { ...loaded, bundle };
}

async function resolveTranslationBundle(bundleId: string): Promise<LoadedBundle> {
  try {
    return await fetchTranslationBundleFromApi(bundleId);
  } catch {
    return { bundle: await loadEmbeddedCultureBundle(bundleId), source: null };
  }
}

export async function loadBuiltinTranslationBundle(bundleId: string): Promise<Record<string, string>> {
  const normalized = normalizeBundleId(bundleId);
  invalidateClientBundleCacheIfRevisionChanged();

  const cached = bundleCache.get(normalized);
  if (cached) {
    return cached.bundle;
  }

  const revision = cachedRevision;
  const packagesTag = cachedPackagesTag;
  const requestKey = `${revision}:${packagesTag}:${normalized}`;
  let request = bundleLoadPromises.get(requestKey);
  if (!request) {
    request = loadBundleForRevision(normalized).then((loaded) => {
      // A newer revision may have arrived meanwhile; its own request fills the cache then.
      if (isCurrentBundle(loaded) || (revision === cachedRevision && packagesTag === cachedPackagesTag)) {
        bundleCache.set(normalized, loaded);
      }
      return loaded;
    }).finally(() => {
      bundleLoadPromises.delete(requestKey);
    });
    bundleLoadPromises.set(requestKey, request);
  }
  return (await request).bundle;
}

async function loadBundleForRevision(bundleId: string): Promise<LoadedBundle> {
  const pending = [...bundleLoadPromises].find(([key]) => key.endsWith(`:${bundleId}`))?.[1];
  if (pending) {
    const loaded = await pending.catch(() => null);
    if (loaded && isCurrentBundle(loaded)) {
      return loaded;
    }
  }
  return resolveTranslationBundle(bundleId);
}

export async function loadMasterTranslationBundle(): Promise<Record<string, string>> {
  try {
    return await loadBuiltinTranslationBundle(MASTER_TRANSLATION_BUNDLE_ID);
  } catch {
    return { ...await loadEnglishCatalog() };
  }
}

async function listBuiltinTranslationKeys(): Promise<string[]> {
  const keys = new Set<string>();
  await Promise.all(
    listBuiltinTranslationBundleIds().map(async (id) => {
      const bundle = await loadBuiltinTranslationBundle(id);
      for (const key of Object.keys(bundle)) {
        keys.add(key);
      }
    }),
  );
  return [...keys].sort((left, right) => left.localeCompare(right));
}

async function loadBuiltinTranslationCatalog(): Promise<{
  keys: string[];
  masterBundle: Record<string, string>;
  defaultBundles: Record<string, Record<string, string>>;
}> {
  const bundleIds = listBuiltinTranslationBundleIds();
  const loadedBundles = await Promise.all(
    bundleIds.map(async (bundleId) => [bundleId, await loadBuiltinTranslationBundle(bundleId)] as const),
  );
  const defaultBundles = Object.fromEntries(loadedBundles);
  const keys = await listBuiltinTranslationKeys();
  const masterBundle = defaultBundles[MASTER_TRANSLATION_BUNDLE_ID]
    ?? await loadMasterTranslationBundle();

  return { keys, masterBundle, defaultBundles };
}

