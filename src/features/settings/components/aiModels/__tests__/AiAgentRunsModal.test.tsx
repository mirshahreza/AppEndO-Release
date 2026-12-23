// @vitest-environment jsdom
/** #203 — an admin sees which run failed and why, and opens its steps. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { AiAgentRunsModal } from '../AiAgentRunsModal';
import { AiModelsSection } from '../AiModelsSection';
import type { AiModelsSectionModel } from '../useAiModelsSection';

const run = {
  runId: 'run-1', status: 'failed', origin: 'schedule', agentKey: 'platform.assistant', agentVersion: 1, skillId: null, ownerUserId: 7, ownerLabel: 'sara',
  startedAt: '2026-12-01T10:00:00.000Z', endedAt: '2026-12-01T10:00:42.000Z', failure: { code: 'model_auth', detail: 'openai (HTTP 401)' },
  cost: { modelCalls: 1, inputTokens: 100, outputTokens: 20, costMicros: 1500, currency: 'USD' },
};
const detail = {
  ...run,
  hasEarlierSteps: false,
  steps: [
    { at: '2026-12-01T10:00:01.000Z', kind: 'tool', tool: 'run_operation', operationId: 'shop.orders.create', ok: false, errorCode: 'request_failed', statusCode: 409, durationMs: 1200 },
    { at: '2026-12-01T10:00:42.000Z', kind: 'status', status: 'failed' },
  ],
};
const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../../../../../shared/api/queries/aiAgentRuns', () => ({
  useAgentRunsQuery: (query: unknown) => { list(query); return { data: { items: [run], page: 1, pageSize: 25, hasMore: true }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }; },
  useAgentRunQuery: () => ({ data: detail, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock('../../../../../shared/api/queries/aiAgentStops', () => ({ useAgentStopUsersQuery: () => ({ data: [], isFetching: false }) }));
// The other dialogs of the section need its whole page model.
vi.mock('../AiModelFormModal', () => ({ AiModelFormModal: () => null }));
vi.mock('../AiProviderFormModal', () => ({ AiProviderFormModal: () => null }));
afterEach(cleanup);

it('lists the runs with their cause, filters, pages, and shows the steps of one', () => {
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <AiAgentRunsModal open onClose={() => undefined} />
    </CultureProvider>,
  );
  expect(screen.getByText(/refused the key/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Older' }));
  expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  fireEvent.click(screen.getByRole('button', { name: /Details of the run of sara/ }));
  expect(screen.getByText('shop.orders.create')).toBeTruthy();
  expect(screen.getByText('HTTP 409')).toBeTruthy();
  expect(within(screen.getByRole('note')).getByText('openai (HTTP 401)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to the list' }));
  expect(screen.getByRole('button', { name: /Details of the run of sara/ })).toBeTruthy();
});

it('opens from its button in the AI models section', () => {
  const page = { settingsQuery: { isLoading: true, isFetching: false, isError: false, data: undefined, refetch: vi.fn() }, treeRows: [], searchInput: '', toast: null } as unknown as AiModelsSectionModel;
  renderWithQueryClient(
    <CultureProvider cultureId="us" translationBundleSource="embedded">
      <AiModelsSection page={page} />
    </CultureProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Agent runs' }));
  expect(screen.getByRole('button', { name: /Details of the run of sara/ })).toBeTruthy();
});
