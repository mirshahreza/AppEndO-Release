// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithQueryClient as render } from '../../../test-support/renderWithProviders';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('../../../shared/api/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../shared/api/client')>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
}));
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../core/culture/CultureContext')>(),
  useCultureT: () => (key: string) => key,
}));

import { ProfileSecondFactorModal } from '../ProfileSecondFactorModal';

const ok = (data: object) => ({ data: { success: true, ...data }, response: { ok: true, status: 200 } });
const button = (name: string) => screen.findByRole('button', { name });

describe('ProfileSecondFactorModal (#327)', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue(ok({ enabled: false, enabledAt: null, recoveryCodesLeft: 0 }));
    mocks.post.mockReset();
  });
  afterEach(() => cleanup());

  it('goes from the password over the picture to the recovery codes, which only "saved" closes', async () => {
    const onClose = vi.fn();
    mocks.post
      .mockResolvedValueOnce(ok({ secret: 'ABCDEFGH', otpauthUri: 'otpauth://totp/x?secret=ABCDEFGH', expiresInSeconds: 600 }))
      .mockResolvedValueOnce(ok({ recoveryCodes: ['AAAA-BBBB-CCCC-DDDD'] }));
    render(<ProfileSecondFactorModal open onClose={onClose} />);

    fireEvent.click(await button('profile.secondFactor.start'));
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: 'secret words' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByTestId('ui-qr-svg')).toBeTruthy();
    expect(screen.getByText('ABCD EFGH')).toBeTruthy();
    expect(mocks.post).toHaveBeenLastCalledWith('/api/auth/second-factor/enrol', { password: 'secret words' });

    fireEvent.change(document.querySelector('input[autocomplete="one-time-code"]')!, { target: { value: '123456' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByText('AAAA-BBBB-CCCC-DDDD')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(await button('profile.secondFactor.saved'));
    await waitFor(() => expect(screen.queryByText('AAAA-BBBB-CCCC-DDDD')).toBeNull());
  });

  it('turns off with the password and a code', async () => {
    mocks.get.mockResolvedValue(ok({ enabled: true, enabledAt: null, recoveryCodesLeft: 9 }));
    mocks.post.mockResolvedValue(ok({}));
    render(<ProfileSecondFactorModal open onClose={vi.fn()} />);
    fireEvent.click(await button('profile.secondFactor.turnOff'));
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: 'secret words' } });
    fireEvent.change(document.querySelector('input[autocomplete="one-time-code"]')!, { target: { value: '123456' } });
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/api/auth/second-factor/turn-off', { password: 'secret words', otpCode: '123456' }));
  });
});
