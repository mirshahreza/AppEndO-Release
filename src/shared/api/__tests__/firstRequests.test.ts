/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFirst, takeFirstRequest } from '../firstRequests';
import { firstRequestsScript, FIRST_REQUEST_PATHS } from '../../../../scripts/vite/firstRequestsScript';

const reply = (body: string, status = 200) => new Response(body, { status });

afterEach(() => {
  delete window.__appendoFirstRequests;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('requests started in the page head', () => {
  it('answers the first call from the started request and sends the next one', async () => {
    const network = vi.fn(async () => reply('network'));
    vi.stubGlobal('fetch', network);
    window.__appendoFirstRequests = { '/api/boot': Promise.resolve(reply('early')) };
    expect(await (await fetchFirst('/api/boot')).text()).toBe('early');
    expect(network).not.toHaveBeenCalled();
    expect(await (await fetchFirst('/api/boot')).text()).toBe('network');
  });

  it.each([
    ['failed', () => Promise.reject(new TypeError('offline'))],
    ['answered 503', () => Promise.resolve(reply('starting', 503))],
  ])('sends the request again when the started one %s', async (_name, started) => {
    vi.stubGlobal('fetch', vi.fn(async () => reply('network')));
    window.__appendoFirstRequests = { '/api/boot': started() };
    expect(await (await fetchFirst('/api/boot')).text()).toBe('network');
  });

  it('stops waiting when the caller aborts', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    window.__appendoFirstRequests = { '/api/boot': new Promise(() => {}) };
    const controller = new AbortController();
    const pending = fetchFirst('/api/boot', { signal: controller.signal });
    controller.abort(new DOMException('stop', 'AbortError'));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(network).not.toHaveBeenCalled();
  });

  it('starts the shared requests, and the translations of the culture in the address', () => {
    const fetchMock = vi.fn((_path: string, _init: RequestInit) => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState(null, '', '/ir/studio/dashboard');
    // eslint-disable-next-line no-new-func
    new Function(firstRequestsScript())();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      ...FIRST_REQUEST_PATHS, '/api/platform/culture-translations/bundle/ir',
    ]);
    expect(takeFirstRequest('/api/auth/me')).not.toBeNull();
    expect(takeFirstRequest('/api/auth/me')).toBeNull();

    fetchMock.mockClear();
    window.history.replaceState(null, '', '/login');
    new Function(firstRequestsScript())();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([...FIRST_REQUEST_PATHS]);
  });
});
