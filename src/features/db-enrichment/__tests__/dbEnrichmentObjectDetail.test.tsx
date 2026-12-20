// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import type { DbEnrichmentKnowledge, DbEnrichmentObjectSummary } from '../../../shared/api/contracts/db-enrichment';

// Keys come back as they are, so the assertions name the key each label uses.
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useOptionalCultureT: () => (key: string) => key,
}));
import { DbEnrichmentObjectDetail, buildDbEnrichmentLineage } from '../components/DbEnrichmentObjectDetail';

const OBJECTS: DbEnrichmentObjectSummary[] = [
  { objectType: 'TABLE', objectName: 'orders', tablePurpose: null, tableConfidence: null, status: 'inferred', importance: 0.9, rowCount: 1, childCount: 2, childDescribedCount: 1 },
  { objectType: 'TABLE', objectName: 'customers', tablePurpose: null, tableConfidence: null, status: 'inferred', importance: 0.5, rowCount: 1, childCount: 1, childDescribedCount: 1 },
  { objectType: 'TABLE', objectName: 'audit_log', tablePurpose: null, tableConfidence: null, status: 'inferred', importance: 0.1, rowCount: 1, childCount: 1, childDescribedCount: 1 },
  { objectType: 'PROCEDURE', objectName: 'usp_report', tablePurpose: null, tableConfidence: null, status: 'inferred', importance: 0.2, rowCount: null, childCount: 0, childDescribedCount: 0 },
];

const VIEW: DbEnrichmentKnowledge = {
  dataSourceId: 'ds-1',
  objectType: 'VIEW',
  objectName: 'v_open_orders',
  tablePurpose: 'Open orders with their customer.',
  tableConfidence: 0.7,
  objectConfidenceBasis: 'definition_read',
  objectEvidence: [{ basis: 'definition_read' }],
  status: 'inferred',
  importance: 0.6,
  rowCount: null,
  definition: 'CREATE VIEW v_open_orders AS SELECT o.id FROM dbo.orders o JOIN [customers] c ON c.id = o.customer_id',
  parentObject: null,
  existingComment: null,
  dependsOn: [{ objectType: 'TABLE', objectName: 'orders' }],
  usedBy: [{ objectType: 'PROCEDURE', objectName: 'usp_report' }],
  columns: [
    { columnName: 'id', dataType: 'int', meaning: 'Order id.', confidence: 0.5, confidenceBasis: 'template', status: 'needs-review', evidence: [{ basis: 'template', note: 'primary key' }] },
    { columnName: 'note', dataType: 'nvarchar', meaning: '', confidence: 0, confidenceBasis: 'unresolved', status: 'pending', evidence: [] },
  ],
  parameters: [],
  relations: [],
  definitionInsight: { reads: ['dbo.orders', '[customers]', '#tmp'], writes: ['audit_log'], rules: [], filters: [], grounded: true, ungroundedNames: [] },
  definitionHash: 'h',
};

const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({
  url: String(url),
  method: (init as RequestInit | undefined)?.method ?? 'GET',
  body: (init as RequestInit | undefined)?.body ? JSON.parse(String((init as RequestInit).body)) : undefined,
}));

const renderDetail = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onOpen = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <DbEnrichmentObjectDetail dataSourceId="ds-1" item={VIEW} objects={OBJECTS} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  return { onOpen };
};

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async (url: string) => new Response(JSON.stringify(
    String(url).includes('/objects/rerun') ? { success: true, runId: 31, jobId: 4 } : { success: true, item: VIEW },
  ), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('#112 Phase 2 — Explorer object detail', () => {
  it('builds lineage from dependencies and the definition, resolving names to objects', () => {
    const lineage = buildDbEnrichmentLineage(VIEW, OBJECTS);
    expect(lineage.upstream.map((entry) => [entry.name, entry.ref?.objectName ?? null])).toEqual([
      ['orders', 'orders'],
      ['[customers]', 'customers'],
      ['#tmp', null],
    ]);
    expect(lineage.downstream.map((entry) => entry.ref?.objectType)).toEqual(['PROCEDURE']);
    expect(lineage.writes.map((entry) => entry.ref?.objectName)).toEqual(['audit_log']);
  });

  it('opens an object from the lineage', () => {
    const { onOpen } = renderDetail();
    fireEvent.click(within(screen.getByTestId('db-enrichment-lineage')).getByText('customers'));
    expect(onOpen).toHaveBeenCalledWith({ objectType: 'TABLE', objectName: 'customers' });
  });

  it('shows what a description rests on', () => {
    renderDetail();
    const row = screen.getByTestId('db-enrichment-column-id');
    expect(within(row).getByTestId('db-enrichment-evidence')).toHaveTextContent('dbEnrichment.export.basisTemplate (primary key)');
  });

  it('saves a person\'s description of a column', async () => {
    renderDetail();
    const row = screen.getByTestId('db-enrichment-column-note');
    fireEvent.click(within(row).getByLabelText('dbEnrichment.explorer.editAria'));
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: 'Free note from the clerk.' } });
    fireEvent.click(within(row).getByText('dbEnrichment.explorer.saveEdit'));
    await waitFor(() => expect(calls().some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls().find((call) => call.method === 'PATCH')).toMatchObject({
      url: expect.stringContaining('/api/db-enrichment/items'),
      body: { dataSourceId: 'ds-1', objectType: 'VIEW', objectName: 'v_open_orders', itemKind: 'COLUMN', itemName: 'note', action: 'describe', description: 'Free note from the clerk.' },
    });
  });

  it('confirms the engine\'s text, and offers no confirmation for an empty description', async () => {
    renderDetail();
    expect(within(screen.getByTestId('db-enrichment-column-note')).queryByLabelText('dbEnrichment.explorer.verifyAria')).toBeNull();
    fireEvent.click(within(screen.getByTestId('db-enrichment-column-id')).getByLabelText('dbEnrichment.explorer.verifyAria'));
    await waitFor(() => expect(calls().some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls().find((call) => call.method === 'PATCH')?.body).toMatchObject({ itemKind: 'COLUMN', itemName: 'id', action: 'verify' });
  });

  it('describes the object again', async () => {
    renderDetail();
    fireEvent.click(screen.getByText('dbEnrichment.explorer.rerun'));
    await waitFor(() => expect(calls().some((call) => call.url.includes('/objects/rerun'))).toBe(true));
    expect(calls().find((call) => call.url.includes('/objects/rerun'))).toMatchObject({
      method: 'POST',
      body: { dataSourceId: 'ds-1', objectType: 'VIEW', objectName: 'v_open_orders' },
    });
  });
});
