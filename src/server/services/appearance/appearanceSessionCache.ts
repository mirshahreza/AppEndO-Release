import { buildAppearanceSession } from './appearance.service';

type AppearanceSessionPayload = Awaited<ReturnType<typeof buildAppearanceSession>>;

const APPEARANCE_SESSION_CACHE_TTL_MS = 60_000;

type CacheEntry = {
  expiresAt: number;
  value: AppearanceSessionPayload;
};

const cache = new Map<string, CacheEntry>();

const cacheKey = (userId: number, mountId: string): string => `${userId}|${mountId.trim() || 'studio'}`;

export const invalidateAppearanceSessionCache = (userId?: number): void => {
  if (userId === undefined) {
    cache.clear();
    return;
  }
  const prefix = `${userId}|`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
};

export const buildAppearanceSessionCached = async (
  userId: number,
  mountId: string,
  roles?: string[],
): Promise<AppearanceSessionPayload> => {
  const key = cacheKey(userId, mountId);
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value;
  }
  const value = await buildAppearanceSession(userId, mountId, roles);
  cache.set(key, { value, expiresAt: Date.now() + APPEARANCE_SESSION_CACHE_TTL_MS });
  return value;
};