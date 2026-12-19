import { designerFetch } from './bindingMutationRuntime';

/** Shared TTL for designer LOV / static GET caching (preview + published companions). */
export const DESIGNER_STATIC_GET_CACHE_TTL_MS = 300_000;

type DesignerStaticGetCacheEntry = { expiresAt: number; payload: unknown };

const designerStaticGetCache = new Map<string, DesignerStaticGetCacheEntry>();
const designerStaticGetInFlight = new Map<string, Promise<unknown>>();

export const readDesignerStaticGetCache = (url: string): unknown | undefined => {
  const hit = designerStaticGetCache.get(url);
  if (!hit) {
    return undefined;
  }
  if (hit.expiresAt <= Date.now()) {
    designerStaticGetCache.delete(url);
    return undefined;
  }
  return hit.payload;
};

export const writeDesignerStaticGetCache = (url: string, payload: unknown): void => {
  if (!url.includes('/api/base-info/options')) {
    return;
  }
  designerStaticGetCache.set(url, {
    expiresAt: Date.now() + DESIGNER_STATIC_GET_CACHE_TTL_MS,
    payload,
  });
};

export const clearDesignerStaticGetCache = (): void => {
  designerStaticGetCache.clear();
  designerStaticGetInFlight.clear();
};

export async function designerCachedGetJson(
  url: string,
  init?: RequestInit & { skipCache?: boolean },
): Promise<unknown> {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error('Empty request URL');
  }

  if (!init?.skipCache) {
    const cached = readDesignerStaticGetCache(trimmed);
    if (cached !== undefined) {
      return cached;
    }
  }

  const headersKey = JSON.stringify(init?.headers ?? {});
  const inflightKey = `${trimmed}|${headersKey}`;
  let payloadPromise = designerStaticGetInFlight.get(inflightKey);
  if (!payloadPromise) {
    payloadPromise = (async () => {
      const response = await designerFetch(trimmed, {
        method: 'GET',
        credentials: 'include',
        ...init,
        headers: init?.headers,
      });
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }
      return response.json();
    })().finally(() => {
      designerStaticGetInFlight.delete(inflightKey);
    });
    designerStaticGetInFlight.set(inflightKey, payloadPromise);
  }

  const payload = await payloadPromise;
  if (!init?.skipCache) {
    writeDesignerStaticGetCache(trimmed, payload);
  }
  return payload;
}