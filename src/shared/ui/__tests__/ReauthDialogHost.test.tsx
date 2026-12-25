// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderWithQueryClient as render } from '../../../test-support/renderWithProviders';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), providers: [] as Array<{ id: string; label: string }> }));

vi.mock('../../api/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/client')>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
}));
vi.mock('../../lib/authPublicConfig', () => ({ useAuthPublicConfig: () => ({ config: { identityProviders: mocks.providers } }) }));

import { confirmRecentSignIn } from '../../api/reauthGate';
import { ReauthDialogHost } from '../ReauthDialogHost';

const renderHost = (path = '/us/studio') => render(<MemoryRouter initialEntries={[path]}><ReauthDialogHost /></MemoryRouter>);
const ok = (data: object) => ({ data: { success: true, ...data }, response: { ok: true, status: 200 } });
const typeInto = (selector: string, value: string) => {
  fireEvent.change(document.querySelector(selector)!, { target: { value } });
};
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('ReauthDialogHost (#327)', () => {
  // The dialog is loaded when it is needed; the first load is slow in a test.
  beforeAll(async () => { await import('../ReauthDialog'); }, 60_000);

  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue(ok({ enabled: false }));
    mocks.post.mockReset().mockResolvedValue(ok({}));
    mocks.providers = [];
  });
  afterEach(() => cleanup());

  it('shows nothing until a request asks, then takes the password', async () => {
    renderHost();
    expect(screen.queryByRole('dialog')).toBeNull();
    const confirmed = confirmRecentSignIn();
    await waitFor(() => expect(document.querySelector('input[type="password"]')).toBeTruthy());
    typeInto('input[type="password"]', 'my password');
    submit();
    expect(await confirmed).toBe(true);
    expect(mocks.post).toHaveBeenCalledWith('/api/auth/reauth', { password: 'my password' });
    await waitFor(() => expect(document.querySelector('form')).toBeNull());
  });

  it('asks for the code when two-step sign-in is on, and stays open after a wrong one', async () => {
    mocks.get.mockResolvedValue(ok({ enabled: true }));
    mocks.post.mockResolvedValueOnce({ data: { success: false, errorKey: 'auth.public.wrongSecondFactorCode' }, response: { ok: false, status: 400 } });
    renderHost();
    const confirmed = confirmRecentSignIn();
    await waitFor(() => expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeTruthy());
    typeInto('input[autocomplete="one-time-code"]', '111111');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    typeInto('input[autocomplete="one-time-code"]', '222222');
    submit();
    expect(await confirmed).toBe(true);
    expect(mocks.post).toHaveBeenLastCalledWith('/api/auth/reauth', { otpCode: '222222' });
  });

  it('offers a new sign-in at the provider to people without a password', async () => {
    mocks.providers = [{ id: 'corp', label: 'Corp SSO' }];
    renderHost();
    void confirmRecentSignIn();
    expect(await screen.findByText('Corp SSO')).toBeTruthy();
  });

  it('speaks the language of the page it opens on', async () => {
    renderHost('/ir/studio/users');
    void confirmRecentSignIn();
    expect(await screen.findByText('تأیید کنید که خودتان هستید', undefined, { timeout: 20_000 })).toBeTruthy();
  }, 30_000);

  it('answers no when it goes away', async () => {
    const view = renderHost();
    const confirmed = confirmRecentSignIn();
    view.unmount();
    expect(await confirmed).toBe(false);
  });
});
