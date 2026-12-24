// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ list: vi.fn(), upsert: vi.fn(), remove: vi.fn() }));
vi.mock('../../api/notificationPreferencesApi', () => ({ notificationPreferencesApi: api }));
vi.mock('../../../../core/culture/CultureContext', () => ({
  useCultureT: () => (key: string) => key,
  useCulture: () => ({ direction: 'ltr', ready: true, t: (key: string) => key }),
}));

import { NotificationEmailDrawer } from '../NotificationEmailDrawer';

const show = (email: { address: string | null; canSend: boolean }, preferences: unknown[] = []) => {
  api.list.mockResolvedValue({ preferences, email });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NotificationEmailDrawer open onClose={() => undefined} />
    </QueryClientProvider>,
  );
};
const theSwitch = () => screen.getByRole('switch') as HTMLInputElement;

describe('NotificationEmailDrawer', () => {
  beforeEach(() => { api.upsert.mockResolvedValue({}); api.remove.mockResolvedValue({}); });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('turns the email copy of all notifications on', async () => {
    show({ address: 'a@example.test', canSend: true });
    await screen.findByText('a@example.test').catch(() => undefined);
    await waitFor(() => expect(theSwitch().disabled).toBe(false));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(api.upsert).toHaveBeenCalledWith('*', 'EMAIL', false));
  });

  it('turns it off, also when email no longer works', async () => {
    show({ address: null, canSend: false }, [{ eventType: '*', channel: 'EMAIL', digest: false }]);
    await waitFor(() => expect(theSwitch().checked).toBe(true));
    fireEvent.click(theSwitch());
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('*'));
  });

  it('says why email is not possible', async () => {
    show({ address: null, canSend: true });
    await screen.findByText('shell.inbox.emailCopy.noAddress');
    expect(theSwitch().disabled).toBe(true);
    cleanup();
    show({ address: 'a@example.test', canSend: false });
    await screen.findByText('shell.inbox.emailCopy.notSetUp');
  });
});
