import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  AUTH_REFRESH_LOCK_TIMEOUT_MS,
  DEFAULT_API_FETCH_TIMEOUT_MS,
  refreshAccessTokenWithLock,
  resetRefreshCoordinationForTests,
} from '../authSession';

const jsonResponse = (status: number, payload: unknown): Response => (
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
);

describe('apiFetch client timeout', () => {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

  afterEach(() => {
    resetRefreshCoordinationForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it('aborts a normal API call when the caller does not pass a signal', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/api/health');

    expect(timeout).toHaveBeenCalledWith(DEFAULT_API_FETCH_TIMEOUT_MS);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('keeps a caller signal and skips the default timeout', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await apiFetch('/api/health', { signal: controller.signal });

    expect(timeout).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('does not time out streams, uploads, or an explicit opt-out', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiFetch('/api/ai/chat/stream', { method: 'POST', body: '{}' });
    await apiFetch('/api/packages/demo/download');
    await apiFetch('/api/health', { timeoutMs: null });
    const form = new FormData();
    form.append('file', 'hello');
    await apiFetch('/api/feedback/attachments', { method: 'POST', body: form });

    expect(timeout).not.toHaveBeenCalled();
  });

  it('waits longer than 5s for the cross-tab refresh lock', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
    const locksRequest = vi.fn(async (
      _name: string,
      _options: LockOptions,
      callback: () => Promise<boolean>,
    ) => callback());
    vi.stubGlobal('navigator', { locks: { request: locksRequest } });
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(refreshAccessTokenWithLock()).resolves.toBe(true);

    expect(locksRequest).toHaveBeenCalledTimes(1);
    expect(timeout).toHaveBeenCalledWith(AUTH_REFRESH_LOCK_TIMEOUT_MS);
    expect(AUTH_REFRESH_LOCK_TIMEOUT_MS).toBe(15_000);
  });
});
