import type { AppBootResponse } from '../../../shared/api/contracts/boot/types';

/** Fresh window. After this, callers still receive the last payload while a rebuild runs. */
export const BOOT_PAYLOAD_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedPayload: AppBootResponse | null = null;
let cachedAtMs = 0;
let inflightBoot: Promise<AppBootResponse> | null = null;
let inflightGeneration = -1;
let cacheGeneration = 0;

export const resetBootPayloadCacheForTests = (): void => {
  cachedPayload = null;
  cachedAtMs = 0;
  inflightBoot = null;
  inflightGeneration = -1;
  cacheGeneration = 0;
};

/** Drop the cached payload so the next read rebuilds. In-flight work from before this call is ignored. */
export const invalidateBootPayloadCache = (): void => {
  cacheGeneration += 1;
  cachedPayload = null;
  cachedAtMs = 0;
};

function startBootRebuild(compute: () => Promise<AppBootResponse>): Promise<AppBootResponse> {
  const generation = cacheGeneration;
  const promise = (async () => {
    const payload = await compute();
    if (generation === cacheGeneration) {
      cachedPayload = payload;
      cachedAtMs = Date.now();
    }
    return payload;
  })().finally(() => {
    if (inflightBoot === promise) {
      inflightBoot = null;
    }
  });
  inflightBoot = promise;
  inflightGeneration = generation;
  return promise;
}

export async function readOrComputeBootPayload(
  compute: () => Promise<AppBootResponse>,
): Promise<AppBootResponse> {
  const now = Date.now();
  if (cachedPayload && now - cachedAtMs < BOOT_PAYLOAD_CACHE_TTL_MS) {
    return cachedPayload;
  }
  if (cachedPayload) {
    if (!inflightBoot || inflightGeneration !== cacheGeneration) {
      void startBootRebuild(compute).catch(() => undefined);
    }
    return cachedPayload;
  }
  if (inflightBoot && inflightGeneration === cacheGeneration) {
    return inflightBoot;
  }
  return startBootRebuild(compute);
}
