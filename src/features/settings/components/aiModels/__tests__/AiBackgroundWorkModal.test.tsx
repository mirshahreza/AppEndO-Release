// @vitest-environment jsdom
/** #203 — the admin sees whose permissions exist and ends one after confirming. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { AiBackgroundWorkModal } from '../AiBackgroundWorkModal';

const { end } = vi.hoisted(() => ({ end: vi.fn(async (_id: string) => undefined) }));
const grant = (id: string, over = {}) => ({
  id, ownerUserId: 7, ownerLabel: 'sara', subjectKind: 'scheduled_action', maxRisk: 'read', status: 'active', expiresAt: '2027-01-20T00:00:00.000Z', lastUsedAt: null, revokedAt: null, createdAt: '2026-12-01T00:00:00.000Z', operationCount: 1, ...over,
});
vi.mock('../../../../../shared/api/queries/myGrants', () => ({
  ADMIN_GRANTS_SHOWN: 200,
  useAdminGrantsQuery: () => ({ data: { items: [grant('a'), grant('b', { status: 'revoked', ownerLabel: null, ownerUserId: 9 })], totalCount: 2 }, isLoading: false, isError: false }),
  useEndGrantAsAdminMutation: () => ({ mutateAsync: end, isPending: false }),
}));
afterEach(cleanup);

it('lists states and ends an active permission only after the admin confirms', async () => {
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <AiBackgroundWorkModal open onClose={() => undefined} />
    </CultureProvider>,
  );
  expect(screen.getByText('#9')).toBeTruthy();
  const buttons = screen.getAllByRole('button', { name: /End the permission of/ });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]!);
  expect(end).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'End' }));
  await waitFor(() => expect(end).toHaveBeenCalledWith('a'));
});
