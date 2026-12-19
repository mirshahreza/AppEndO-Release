// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshAccessTokenWithLock, resetRefreshCoordinationForTests } from '../authSession';

const REFRESH_LOCK_STORAGE_KEY = 'appendo.auth.refresh.lock';

describe('refresh lock across tabs', () => {
  afterEach(() => {
    resetRefreshCoordinationForTests();
    vi.unstubAllGlobals();
  });

  it('does not post a second refresh while another tab holds the lock', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      success: true,
      user: { id: 1, email: 'admin@append.os', role: 'ADMIN', roles: ['ADMIN'] },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(REFRESH_LOCK_STORAGE_KEY, JSON.stringify({
      owner: 'other-tab',
      startedAt: Date.now(),
    }));

    const pending = refreshAccessTokenWithLock();
    await Promise.resolve();
    window.dispatchEvent(new StorageEvent('storage', {
      key: REFRESH_LOCK_STORAGE_KEY,
      newValue: null,
    }));

    await expect(pending).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/auth/me');
  });
});
