import type { DesignerDraftLoadPayload } from '../../domain/component-designer/draftTypes';

const PUBLISHED_SHELL_LAYOUT_CACHE_TTL_MS = 120_000;

type CacheEntry = {
  expiresAt: number;
  draft: DesignerDraftLoadPayload;
};

const cache = new Map<string, CacheEntry>();

const buildPublishedShellLayoutCacheKey = (
  shellKey: string,
  publishedVersion?: number | null,
): string => `${shellKey.trim()}|${publishedVersion ?? 'latest'}`;

export const readPublishedShellLayoutCache = (
  shellKey: string,
  publishedVersion?: number | null,
): DesignerDraftLoadPayload | null => {
  const key = buildPublishedShellLayoutCacheKey(shellKey, publishedVersion);
  const hit = cache.get(key);
  if (!hit || hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.draft;
};

export const writePublishedShellLayoutCache = (
  shellKey: string,
  publishedVersion: number | null | undefined,
  draft: DesignerDraftLoadPayload,
): void => {
  const key = buildPublishedShellLayoutCacheKey(shellKey, publishedVersion);
  cache.set(key, { draft, expiresAt: Date.now() + PUBLISHED_SHELL_LAYOUT_CACHE_TTL_MS });
};

export const invalidatePublishedShellLayoutCache = (): void => {
  cache.clear();
};