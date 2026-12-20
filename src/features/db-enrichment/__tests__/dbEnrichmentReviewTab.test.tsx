// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import type { DbEnrichmentReviewQueue } from '../../../shared/api/contracts/db-enrichment';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';

// Keys come back as they are, so the assertions name the key each label uses.
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useOptionalCultureT: () => (key: string) => key,
}));
import { DbEnrichmentReviewTab } from '../components/DbEnrichmentReviewTab';

const member = (questionId: number, objectName: string, patch: Partial<DbEnrichmentReviewQueue['groups'][number]['members'][number]> = {}) => ({
  questionId,
  objectType: 'TABLE' as const,
  objectName,
  columnName: 'status',
  kind: 'value_glossary' as const,
  question: `What does the "status" column on "${objectName}" represent?`,
  reason: ['Codes without a lookup.'],
  candidates: [],
  draft: null,
  hint: null,
  importance: 0.8,
  confidence: 0.2,
  priority: 0.64,
  answerType: 'text' as const,
  ...patch,
});

const QUEUE: DbEnrichmentReviewQueue = {
  dataSourceId: 'ds-1',
  openQuestions: 3,
  groups: [
    {
      key: 'value_glossary:status',
      kind: 'value_glossary',
      columnName: 'status',
      priority: 1.2,
      members: [
        member(1, 'orders', { draft: 'Order state.', answerType: 'confirm' }),
        member(2, 'invoices', { candidates: ['paid', 'unpaid'], answerType: 'choice' }),
      ],
    },
    {
      key: 'column_meaning:note',
      kind: 'column_meaning',
      columnName: 'note',
      priority: 0.5,
      members: [member(3, 'orders', { columnName: 'note', kind: 'column_meaning', hint: 'Free text.' })],
    },
  ],
};

const fetchMock = vi.fn();
const posts = () => fetchMock.mock.calls
  .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
  .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

const renderTab = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DbEnrichmentReviewTab dataSource={{ id: 'ds-1', name: 'Main' } as DataSourceRecord} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async (url: string, init?: RequestInit) => new Response(JSON.stringify(
    init?.method === 'POST'
      ? { success: true, result: { done: 1, skipped: [], propagated: 2, runId: JSON.parse(String(init.body)).action === 'retry' ? 17 : null } }
      : { success: true, queue: QUEUE },
  ), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (key: string) => screen.getByTestId(`db-enrichment-review-card-${key}`);

describe('#112 Phase 3 — the Review tab', () => {
  it('shows the groups in priority order with each question\'s best answer type', async () => {
    renderTab();
    await waitFor(() => expect(screen.getByTestId('db-enrichment-review-summary')).toBeInTheDocument());
    const status = card('value_glossary:status');
    expect(status).toHaveAttribute('data-active', 'true');
    expect(within(status).getByText('dbEnrichment.review.answerType.confirm')).toBeInTheDocument();
    expect(within(status).getByText('dbEnrichment.review.answerType.choice')).toBeInTheDocument();
    expect(within(card('column_meaning:note')).getByText('Free text.')).toBeInTheDocument();
  });

  it('answers the checked questions of a group and leaves an unchecked one out', async () => {
    renderTab();
    const status = await waitFor(() => card('value_glossary:status'));
    fireEvent.click(within(within(status).getByTestId('db-enrichment-review-member-2')).getByRole('checkbox'));
    fireEvent.change(within(status).getAllByRole('textbox')[0], { target: { value: 'The state of the record.' } });
    fireEvent.click(within(status).getByText('dbEnrichment.review.answerAction'));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).toEqual({ dataSourceId: 'ds-1', questionIds: [1], action: 'answer', answer: 'The state of the record.' });
  });

  it('fills the answer from a candidate', async () => {
    renderTab();
    const status = await waitFor(() => card('value_glossary:status'));
    fireEvent.click(within(status).getByText('paid'));
    expect(within(status).getAllByRole('textbox')[0]).toHaveValue('paid');
  });

  it('moves between cards and confirms the drafts from the keyboard', async () => {
    renderTab();
    await waitFor(() => card('value_glossary:status'));
    const tab = screen.getByTestId('db-enrichment-review');
    fireEvent.keyDown(tab, { key: 'j' });
    expect(card('column_meaning:note')).toHaveAttribute('data-active', 'true');
    fireEvent.keyDown(tab, { key: 'k' });
    expect(card('value_glossary:status')).toHaveAttribute('data-active', 'true');
    fireEvent.keyDown(tab, { key: 'c' });
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).toMatchObject({ questionIds: [1, 2], action: 'confirm' });
  });

  it('tries again with a hint', async () => {
    renderTab();
    const note = await waitFor(() => card('column_meaning:note'));
    fireEvent.click(within(note).getByText('dbEnrichment.review.retryAction'));
    const hint = within(within(note).getByTestId('db-enrichment-review-hint')).getByRole('textbox');
    fireEvent.change(hint, { target: { value: 'Written by the clerk at delivery.' } });
    fireEvent.keyDown(hint, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).toEqual({ dataSourceId: 'ds-1', questionIds: [3], action: 'retry', hint: 'Written by the clerk at delivery.' });
  });

  it('moves the focus to the card that takes the place of a settled one', async () => {
    renderTab();
    await waitFor(() => card('value_glossary:status'));
    const tab = screen.getByTestId('db-enrichment-review');
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(
      init?.method === 'POST'
        ? { success: true, result: { done: 2, skipped: [], propagated: 0, runId: null } }
        : { success: true, queue: { ...QUEUE, openQuestions: 1, groups: [QUEUE.groups[1]] } },
    ), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    fireEvent.keyDown(tab, { key: 'c' });
    await waitFor(() => expect(screen.queryByTestId('db-enrichment-review-card-value_glossary:status')).toBeNull());
    expect(card('column_meaning:note')).toHaveAttribute('data-active', 'true');
  });

  it('ignores shortcuts while typing', async () => {
    renderTab();
    const status = await waitFor(() => card('value_glossary:status'));
    fireEvent.keyDown(within(status).getAllByRole('textbox')[0], { key: 'd' });
    expect(posts()).toHaveLength(0);
  });

  it('says so when nothing is open', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: true, queue: { dataSourceId: 'ds-1', openQuestions: 0, groups: [] } }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    renderTab();
    expect(await screen.findByText('dbEnrichment.review.empty')).toBeInTheDocument();
  });
});
