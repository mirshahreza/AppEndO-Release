import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../authSession';
import { registerReauthPrompt } from '../reauthGate';

const answer = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });
const refused = () => answer(403, { success: false, code: 'REAUTH_REQUIRED', error: 'x' });

describe('apiFetch and a recent sign-in (#327)', () => {
  const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  let unregister: () => void = () => {};

  beforeEach(() => { vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => {
    unregister();
    unregister = () => {};
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('asks, then sends the same request once more', async () => {
    const prompt = vi.fn(async () => true);
    unregister = registerReauthPrompt(prompt);
    fetchMock.mockResolvedValueOnce(refused()).mockResolvedValueOnce(answer(200, { success: true }));
    const response = await apiFetch('/api/users/7/roles', { method: 'PUT', body: '{"roles":["STAFF"]}' });
    expect(response.status).toBe(200);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: 'PUT', body: '{"roles":["STAFF"]}' });
  });

  it('does not ask again when the second try is refused', async () => {
    const prompt = vi.fn(async () => true);
    unregister = registerReauthPrompt(prompt);
    fetchMock.mockImplementation(async () => refused());
    expect((await apiFetch('/api/users/7/roles', { method: 'PUT', body: '{}' })).status).toBe(403);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives the refusal, still readable, to the caller when the user closes the dialog', async () => {
    unregister = registerReauthPrompt(async () => false);
    fetchMock.mockResolvedValue(refused());
    const response = await apiFetch('/api/users/7/roles', { method: 'PUT', body: '{}' });
    expect(await response.json()).toMatchObject({ code: 'REAUTH_REQUIRED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('leaves every other 403 alone', async () => {
    const prompt = vi.fn(async () => true);
    unregister = registerReauthPrompt(prompt);
    fetchMock.mockImplementation(async () => answer(403, { success: false, code: 'REAUTH_NOT_POSSIBLE' }));
    expect((await apiFetch('/api/users/7/roles', { method: 'PUT', body: '{}' })).status).toBe(403);
    expect(prompt).not.toHaveBeenCalled();
  });

  it('shows one dialog for requests refused together', async () => {
    let confirm: (value: boolean) => void = () => {};
    const prompt = vi.fn(() => new Promise<boolean>((resolve) => { confirm = resolve; }));
    unregister = registerReauthPrompt(prompt);
    let confirmed = false;
    fetchMock.mockImplementation(async () => (confirmed ? answer(200, {}) : refused()));
    const both = Promise.all([apiFetch('/api/a', { method: 'POST' }), apiFetch('/api/b', { method: 'POST' })]);
    await vi.waitFor(() => expect(prompt).toHaveBeenCalled());
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    confirmed = true;
    confirm(true);
    expect((await both).map((item) => item.status)).toEqual([200, 200]);
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});
