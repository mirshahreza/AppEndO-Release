import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBootResponse } from '../../../../shared/api/contracts/boot/types';
import {
  BOOT_PAYLOAD_CACHE_TTL_MS,
  invalidateBootPayloadCache,
  readOrComputeBootPayload,
  resetBootPayloadCacheForTests,
} from '../bootPayloadCache';

const payload = (marker: number): AppBootResponse => ({ marker } as unknown as AppBootResponse);

afterEach(() => {
  resetBootPayloadCacheForTests();
  vi.restoreAllMocks();
});

describe('boot payload cache', () => {
  it('reuses a fresh payload', async () => {
    const compute = vi.fn(async () => payload(1));
    await readOrComputeBootPayload(compute);
    await readOrComputeBootPayload(compute);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('serves the previous payload while a rebuild runs after the ttl', async () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let release: (value: AppBootResponse) => void = () => undefined;
    const compute = vi.fn()
      .mockImplementationOnce(async () => payload(1))
      .mockImplementationOnce(() => new Promise<AppBootResponse>((resolve) => {
        release = resolve;
      }));

    await readOrComputeBootPayload(compute);
    now += BOOT_PAYLOAD_CACHE_TTL_MS + 1;
    const stale = await readOrComputeBootPayload(compute);
    expect(stale).toEqual(payload(1));
    expect(compute).toHaveBeenCalledTimes(2);

    release(payload(2));
    await vi.waitFor(async () => {
      const fresh = await readOrComputeBootPayload(compute);
      expect(fresh).toEqual(payload(2));
    });
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('rebuilds after an explicit invalidation', async () => {
    const compute = vi.fn(async () => payload(compute.mock.calls.length));
    await readOrComputeBootPayload(compute);
    invalidateBootPayloadCache();
    const next = await readOrComputeBootPayload(compute);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(next).toEqual(payload(2));
  });
});
