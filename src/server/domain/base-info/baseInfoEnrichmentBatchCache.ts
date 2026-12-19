type BaseInfoEnrichmentCachedRow = Record<string, unknown>;

type CacheEntry = {
  expiresAt: number;
  /** Null means the id was looked up and has no row. */
  row: BaseInfoEnrichmentCachedRow | null;
};

const TTL_MS = 45_000;
const MAX_ENTRIES = 4096;

const cache = new Map<string, CacheEntry>();

const cacheKey = (cultureId: string, id: string): string => `${cultureId}\0${id}`;

export const resetBaseInfoEnrichmentBatchCacheForTests = (): void => {
  cache.clear();
};

const touch = (key: string, entry: CacheEntry): void => {
  cache.delete(key);
  cache.set(key, entry);
};

/** `undefined` is a miss. `null` is a cached absence. */
export const readCachedBaseInfoEnrichmentRow = (
  cultureId: string,
  id: string,
): BaseInfoEnrichmentCachedRow | null | undefined => {
  const key = cacheKey(cultureId, id);
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  touch(key, entry);
  return entry.row;
};

export const writeCachedBaseInfoEnrichmentRow = (
  cultureId: string,
  id: string,
  row: BaseInfoEnrichmentCachedRow | null,
): void => {
  const key = cacheKey(cultureId, id);
  if (!cache.has(key) && cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) {
      cache.delete(oldest);
    }
  }
  touch(key, { row, expiresAt: Date.now() + TTL_MS });
};
