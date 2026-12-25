/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAppBoot } from '../boot';

const bootReply = () => new Response(JSON.stringify({
  success: true,
  roleKey: 'admin',
  runtimeConfig: { version: 'v1', mounts: [], shells: [], pages: [], navigations: [] },
  cultures: { enabledCulturePackIds: ['us'], defaultCultureId: 'us' },
  cultureTranslations: { revision: 7, packagesTag: 'packages-1', cultureOverrides: {} },
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  delete window.__appendoFirstRequests;
  vi.unstubAllGlobals();
});

describe('application boot request', () => {
  it('reads everything from the one request the page head started', async () => {
    const network = vi.fn(async () => bootReply());
    vi.stubGlobal('fetch', network);
    window.__appendoFirstRequests = { '/api/boot': Promise.resolve(bootReply()) };

    const boot = await fetchAppBoot();
    expect(network).not.toHaveBeenCalled();
    expect(boot.runtimeConfig.version).toBe('v1');
    // Without the tag the bundle started in the page head never fits and downloads twice.
    expect(boot.cultureTranslations).toMatchObject({ revision: 7, packagesTag: 'packages-1' });

    await fetchAppBoot();
    expect(network).toHaveBeenCalledTimes(1);
  });
});
