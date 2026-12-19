/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { VerifiedQuery } from '../../../../shared/api/contracts/verified-queries';

/** #31 decision 16 — the verified-query list in Data Studio. */

const updateAsync = vi.fn(async (_input: unknown) => ({}));
const deleteAsync = vi.fn(async (_id: number) => undefined);

const items: VerifiedQuery[] = [
  {
    id: 1,
    question: { text: 'total sales per month', culture: 'us' },
    alternateQuestions: ['جمع فروش ماهانه'],
    answer: {
      kind: 'operation',
      reference: { operationId: 'data.sales.pivot', arguments: { year: 2026 }, contract: { id: 'data.sales.pivot', routes: [], risk: 'read', fields: [] } as never, contractHash: 'abc', savedAt: '2026-12-01T00:00:00.000Z' },
    },
    edgeModelIds: ['em_sales'],
    verifiedBy: 3,
    verifiedByName: 'sara',
    verifiedAt: '2026-12-02T10:30:00.000Z',
    note: 'Matches the finance report.',
  },
  {
    id: 2,
    question: { text: 'cancelled orders', culture: 'us' },
    answer: { kind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) FROM dbo.Orders' },
    verifiedBy: 4,
    verifiedByName: null,
    verifiedAt: '2026-12-03T08:00:00.000Z',
  },
];

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

vi.mock('../../../../shared/api/queries/data-api', () => ({
  useEdgeModelsQuery: () => ({ data: [{ id: 'em_sales', objectName: 'Sales' }] }),
}));

vi.mock('../../../../shared/api/queries/verifiedQueries', () => ({
  useVerifiedQueriesQuery: () => ({ data: items, isLoading: false, isError: false }),
  useUpdateVerifiedQueryMutation: () => ({ mutateAsync: updateAsync, isPending: false }),
  useDeleteVerifiedQueryMutation: () => ({ mutateAsync: deleteAsync, isPending: false }),
}));

import { filterVerifiedQueries, VerifiedQueriesDialog } from '../VerifiedQueriesDialog';

afterEach(() => {
  cleanup();
  updateAsync.mockClear();
  deleteAsync.mockClear();
});

describe('VerifiedQueriesDialog', () => {
  it('lists question, answer kind, model and who verified it', () => {
    render(<VerifiedQueriesDialog open onClose={vi.fn()} />);
    const rows = screen.getAllByTestId('verified-query-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('total sales per month')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('dataStudio.verifiedQueries.kindOperation')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('data.sales.pivot')).toBeInTheDocument();
    expect(rows[0]!.textContent).toContain('Sales');
    expect(rows[0]!.textContent).toContain('sara');
    expect(within(rows[1]!).getByText('dataStudio.verifiedQueries.kindSql')).toBeInTheDocument();
    expect(rows[1]!.textContent).toContain('#4');
  });

  it('edits the question, alternates and note', async () => {
    render(<VerifiedQueriesDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'dataStudio.verifiedQueries.edit' })[0]!);
    fireEvent.change(screen.getByLabelText('dataStudio.verifiedQueries.alternates'), { target: { value: 'جمع فروش ماهانه\nrevenue by month\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'dataStudio.verifiedQueries.save' }));
    await waitFor(() => expect(updateAsync).toHaveBeenCalledWith({
      id: 1,
      input: { questionText: 'total sales per month', alternateQuestions: ['جمع فروش ماهانه', 'revenue by month'], note: 'Matches the finance report.' },
    }));
  });

  it('deletes after confirming', async () => {
    render(<VerifiedQueriesDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'dataStudio.verifiedQueries.delete' })[1]!);
    const confirm = screen.getAllByRole('button', { name: 'dataStudio.verifiedQueries.delete' }).at(-1)!;
    fireEvent.click(confirm);
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith(2));
  });

  it('renders nothing when closed, and filters by text', () => {
    const { container } = render(<VerifiedQueriesDialog open={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    expect(filterVerifiedQueries(items, 'dbo.orders').map((item) => item.id)).toEqual([2]);
    expect(filterVerifiedQueries(items, 'فروش').map((item) => item.id)).toEqual([1]);
  });
});
