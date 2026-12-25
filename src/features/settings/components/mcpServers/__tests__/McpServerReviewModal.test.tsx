// @vitest-environment jsdom
/** #327 P4 — an administrator approves how a server starts, then exactly the tools they saw. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { McpServerReviewModal } from '../McpServerReviewModal';

const m = vi.hoisted(() => ({ review: vi.fn() }));
vi.mock('../../../../../shared/api/queries/mcpServers', () => ({
  useReviewMcpServerMutation: () => ({ mutateAsync: m.review, isPending: false }),
}));
afterEach(cleanup);

it('shows the command, then the tools, and approves the list that was shown', async () => {
  m.review
    .mockResolvedValueOnce({
      success: true, approved: false, toolsHash: 'h1',
      tools: [
        { name: 'read_note', description: 'Reads a note', state: 'new', readOnly: false },
        { name: 'send', description: 'Sends it', state: 'changed', readOnly: false },
      ],
    })
    .mockResolvedValueOnce({ success: true, approved: true, toolsHash: 'h1', tools: [] });
  const onApproved = vi.fn();
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <McpServerReviewModal
        server={{
          id: 'mcp-demo-fs', label: 'Demo', enabled: true, transport: 'stdio', command: 'npx', hasEnv: false, managedByPlugin: true,
          review: { fingerprint: 'f1', approved: false, launch: 'npx -y demo-server' },
        }}
        onClose={() => undefined}
        onApproved={onApproved}
      />
    </CultureProvider>,
  );
  expect(screen.getByText('npx -y demo-server')).toBeTruthy();
  expect(m.review).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Start it and read its tools' }));
  await screen.findByText('Reads a note');
  expect(m.review).toHaveBeenLastCalledWith({ id: 'mcp-demo-fs', fingerprint: 'f1' });
  expect(screen.getByText('Changed since it was approved')).toBeTruthy();

  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  fireEvent.click(screen.getByRole('button', { name: 'Approve these tools' }));
  await waitFor(() => expect(onApproved).toHaveBeenCalled());
  expect(m.review).toHaveBeenLastCalledWith({ id: 'mcp-demo-fs', fingerprint: 'f1', toolsHash: 'h1', readOnlyTools: ['read_note'] });
});
