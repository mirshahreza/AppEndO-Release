// @vitest-environment jsdom
/** #203 — an admin sees whose programs connect and ends a key after confirming. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { McpInboundHostModal } from '../McpInboundHostModal';

const m = vi.hoisted(() => ({ end: vi.fn(async (_id: string) => undefined) }));
vi.mock('../../../../../shared/api/queries/mcpClients', () => ({
  ADMIN_MCP_CLIENTS_SHOWN: 200,
  useAdminMcpClientsQuery: () => ({
    data: {
      items: [{ id: 'k1', name: 'Editor', ownerUserId: 7, ownerLabel: 'sara', keyHint: 'ab12', access: 'write', status: 'active', expiresAt: '2027-03-20T00:00:00.000Z', lastUsedAt: null, createdAt: '2026-12-20T00:00:00.000Z' }],
      totalCount: 1,
    },
    isLoading: false, isError: false,
  }),
  useRevokeMcpClientAsAdminMutation: () => ({ mutateAsync: m.end, isPending: false }),
}));
afterEach(cleanup);

it('lists every program with its user and ends one only after the admin confirms', async () => {
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <McpInboundHostModal
        open
        draft={{ enabled: true, whoMayConnect: 'developers' }}
        formError={null}
        isSaving={false}
        onClose={() => undefined}
        onSubmit={() => undefined}
        onDraftChange={() => undefined}
      />
    </CultureProvider>,
  );
  expect(screen.getByText('sara')).toBeTruthy();
  expect(screen.getByText('Reads and changes')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'End the key: Editor' }));
  expect(m.end).not.toHaveBeenCalled();
  const dialogs = screen.getAllByRole('alertdialog');
  fireEvent.click(within(dialogs[dialogs.length - 1]!).getByRole('button', { name: 'End the key' }));
  await waitFor(() => expect(m.end).toHaveBeenCalledWith('k1'));
});
