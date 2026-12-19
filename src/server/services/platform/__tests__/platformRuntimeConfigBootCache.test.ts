import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppBootResponse } from '../../../../shared/api/contracts/boot/types';
import {
  readOrComputeBootPayload,
  resetBootPayloadCacheForTests,
} from '../../boot/bootPayloadCache';
import { invalidatePlatformRuntimeConfig } from '../platformRuntimeConfig.service';

const payload = (version: string) => ({ configVersion: version }) as unknown as AppBootResponse;

describe('invalidatePlatformRuntimeConfig', () => {
  afterEach(() => {
    resetBootPayloadCacheForTests();
  });

  it('drops the cached boot payload so a portal edit applies on the next boot read', async () => {
    const first = vi.fn(async () => payload('v1'));
    const second = vi.fn(async () => payload('v2'));

    await readOrComputeBootPayload(first);
    // Fresh cache: no rebuild.
    expect(await readOrComputeBootPayload(second)).toEqual(payload('v1'));
    expect(second).not.toHaveBeenCalled();

    invalidatePlatformRuntimeConfig();

    expect(await readOrComputeBootPayload(second)).toEqual(payload('v2'));
    expect(second).toHaveBeenCalledTimes(1);
  });
});
