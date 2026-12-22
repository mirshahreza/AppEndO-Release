// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteDataSourceQueryResult } from '../../api/contracts/data-sources/executeQuery';
import { DataSourceQueryResultView } from '../DataSourceQueryResultView';

vi.mock('../../lib/useViewportTier', () => ({ useViewportTier: () => 'phone' }));
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOptionalCultureT: () => (key: string) => key,
}));

const resultOf = (data: unknown[], truncated = false) => (
  { data, truncated } as unknown as ExecuteDataSourceQueryResult
);

describe('DataSourceQueryResultView on a phone', () => {
  afterEach(cleanup);

  it('shows every column with its exact name, id included', () => {
    render(
      <DataSourceQueryResultView
        result={resultOf([{ id: 7, full_name: 'Sara', created_at: null, city: 'Yazd', note: 'n1' }])}
        error={null}
        isSubmitting={false}
      />,
    );
    for (const text of ['id', 'full_name', 'created_at', 'city', 'note', '7', 'Sara', 'Yazd', 'n1', '—']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('translates the running, idle, empty and truncated texts', () => {
    const { rerender } = render(<DataSourceQueryResultView result={null} error={null} isSubmitting />);
    expect(screen.getByRole('status')).toHaveTextContent('dataSources.queryResult.running');
    rerender(<DataSourceQueryResultView result={null} error={null} isSubmitting={false} />);
    expect(screen.getByText('dataStudio.sqlPanel.runIdle')).toBeInTheDocument();
    rerender(<DataSourceQueryResultView result={resultOf([], true)} error={null} isSubmitting={false} />);
    expect(screen.getByText('dataSources.queryResult.empty')).toBeInTheDocument();
    expect(screen.getByText('dataSources.queryResult.truncated')).toBeInTheDocument();
  });

  it('shows an error as an alert in the interface font', () => {
    render(<DataSourceQueryResultView result={null} error="Bad column" isSubmitting={false} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Bad column');
    expect(screen.getByRole('alert')).not.toHaveClass('font-mono');
  });
});
