import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../authSession';

const jsonResponse = (status: number, payload: unknown): Response => (
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
);

describe('apiFetch data API 504', () => {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('does not retry a data API GET that returns 504', async () => {
    fetchMock.mockResolvedValue(jsonResponse(504, {
      success: false,
      error: 'Data API execution timed out.',
    }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/vertical-product/members?page=1');

    expect(response.status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a data API POST that returns 504', async () => {
    fetchMock.mockResolvedValue(jsonResponse(504, { success: false }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/ops/jobs', { method: 'POST', body: '{}' });

    expect(response.status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
