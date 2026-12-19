const TAG_INDEX_CACHE_TTL_MS = 20_000;
const TAG_INDEX_CACHE_MAX = 256;

let tagIndexCache = new Map<number, { expiresAt: number; index: Map<string, Set<string>> }>();

const resetPersonalInboxFolderTagIndexCacheForTests = (): void => {
  tagIndexCache.clear();
};

export const invalidatePersonalInboxFolderTagIndexCache = (userId: number): void => {
  tagIndexCache.delete(userId);
};

export const readPersonalInboxFolderTagIndexCache = (
  userId: number,
): Map<string, Set<string>> | null => {
  const entry = tagIndexCache.get(userId);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    tagIndexCache.delete(userId);
    return null;
  }
  return entry.index;
};

export const writePersonalInboxFolderTagIndexCache = (
  userId: number,
  index: Map<string, Set<string>>,
): void => {
  if (tagIndexCache.size >= TAG_INDEX_CACHE_MAX) {
    tagIndexCache.clear();
  }
  tagIndexCache.set(userId, {
    index,
    expiresAt: Date.now() + TAG_INDEX_CACHE_TTL_MS,
  });
};