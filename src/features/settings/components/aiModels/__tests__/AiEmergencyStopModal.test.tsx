// @vitest-environment jsdom
/** #203 — an admin stops the assistant after confirming, and lifts a stop. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { AiEmergencyStopModal } from '../AiEmergencyStopModal';

const m = vi.hoisted(() => ({ stop: vi.fn(async (_input: unknown) => ({})), lift: vi.fn(async (_id: string) => undefined) }));
vi.mock('../../../../../shared/api/queries/aiAgentStops', () => ({
  useAgentStopsQuery: () => ({
    data: { items: [{ id: '4', scope: 'user', targetKey: '7', targetLabel: 'sara', reason: 'odd', createdByLabel: 'admin', createdAt: '2026-12-23T08:00:00.000Z' }], packages: ['shop-demo'] },
    isLoading: false, isError: false,
  }),
  useAgentStopUsersQuery: () => ({ data: [], isFetching: false }),
  useStopAgentsMutation: () => ({ mutateAsync: m.stop, isPending: false }),
  useLiftAgentStopMutation: () => ({ mutateAsync: m.lift, isPending: false }),
}));
afterEach(cleanup);

const confirm = (name: string) => {
  const dialogs = screen.getAllByRole('alertdialog');
  fireEvent.click(within(dialogs[dialogs.length - 1]!).getByRole('button', { name }));
};

it('stops for everyone and lifts a stop, each only after the admin confirms', async () => {
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <AiEmergencyStopModal open onClose={() => undefined} />
    </CultureProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Stop the assistant' }));
  expect(m.stop).not.toHaveBeenCalled();
  confirm('Stop the assistant');
  await waitFor(() => expect(m.stop).toHaveBeenCalledWith({ scope: 'all' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Lift the stop for sara' }));
  expect(m.lift).not.toHaveBeenCalled();
  confirm('Lift');
  await waitFor(() => expect(m.lift).toHaveBeenCalledWith('4'));
});
