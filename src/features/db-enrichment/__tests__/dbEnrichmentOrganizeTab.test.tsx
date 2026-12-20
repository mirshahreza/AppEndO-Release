// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentDomain, type DbEnrichmentTerm } from '../../../shared/api/contracts/db-enrichment';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';

// Keys come back as they are, so the assertions name the key each label uses.
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useOptionalCultureT: () => (key: string) => key,
}));
import { DbEnrichmentOrganizeTab, filterDomains, filterTerms } from '../components/DbEnrichmentOrganizeTab';
import { filterVerifiedSqlQueries } from '../components/DbEnrichmentVerifiedQueriesPanel';
import { searchHitName } from '../components/DbEnrichmentSearchPanel';
import { parseSynonyms } from '../components/DbEnrichmentTermDialog';

const domain = (id: number, key: string, name: string, patch: Partial<DbEnrichmentDomain> = {}): DbEnrichmentDomain => ({
  id,
  dataSourceId: 'ds-1',
  key,
  name,
  description: `${name} of the business.`,
  members: [{ objectType: 'TABLE', objectName: `${key}_main`, source: 'prefix' }],
  cohesion: 0.8,
  confidence: 0.6,
  status: 'inferred',
  updatedAt: null,
  ...patch,
});

const term = (id: number, word: string, patch: Partial<DbEnrichmentTerm> = {}): DbEnrichmentTerm => ({
  id,
  dataSourceId: 'ds-1',
  term: word,
  definition: `Meaning of ${word}.`,
  synonyms: [],
  domainKeys: ['orders'],
  refs: [],
  confidence: 0.6,
  status: 'inferred',
  updatedAt: null,
  ...patch,
});

const DOMAINS = [
  domain(1, 'orders', 'Orders', { members: [{ objectType: 'TABLE', objectName: 'order_lines', source: 'prefix' }, { objectType: 'VIEW', objectName: 'v_order_totals', source: 'graph' }] }),
  domain(2, 'billing', 'Billing', { status: 'verified' }),
  domain(3, 'old', 'Old stuff', { status: 'dismissed' }),
];
const TERMS = [
  term(11, 'Quantity', { synonyms: ['qty'] }),
  term(10, 'Customer'),
  term(12, 'Gone', { status: 'dismissed' }),
];

const INDEX_STATUS = {
  dataSourceId: 'ds-1',
  enabled: true,
  modelId: 'Xenova/multilingual-e5-small',
  model: { state: 'ready', progressPercent: null, error: null },
  documents: 120,
  staleDocuments: 0,
  updatedAt: '2026-12-20T10:00:00.000Z',
};
const SEARCH_HITS = [
  { kind: 'column', objectType: 'TABLE', objectName: 'orders', columnName: 'total', term: null, text: 'orders.total — The order amount.', score: 0.82, lexical: 0.5, semantic: 0.91 },
  { kind: 'term', objectType: null, objectName: null, columnName: null, term: 'Invoice', text: 'Invoice — A bill.', score: 0.4, lexical: 0, semantic: 0.85 },
];

const VERIFIED = [
  { id: 5, question: { text: 'open orders per customer', culture: 'us' }, answer: { kind: 'sql', dataSourceId: 'ds-1', sql: 'SELECT customer_id FROM orders' }, verifiedBy: 1, verifiedByName: 'admin', verifiedAt: '2026-12-19T08:00:00.000Z' },
  { id: 6, question: { text: 'other database', culture: 'us' }, answer: { kind: 'sql', dataSourceId: 'ds-2', sql: 'SELECT 2' }, verifiedBy: 1, verifiedAt: '2026-12-19T08:00:00.000Z' },
  { id: 7, question: { text: 'an operation', culture: 'us' }, answer: { kind: 'operation', reference: { operationId: 'x', arguments: {} } }, verifiedBy: 1, verifiedAt: '2026-12-19T08:00:00.000Z' },
];

const fetchMock = vi.fn();
const sent = (method: string) => fetchMock.mock.calls
  .filter(([, init]) => (init as RequestInit | undefined)?.method === method)
  .map(([url, init]) => ({ url: String(url), body: JSON.parse(String((init as RequestInit).body)) }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

const renderTab = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DbEnrichmentOrganizeTab dataSource={{ id: 'ds-1', name: 'Main' } as DataSourceRecord} onOpenDocumentation={() => undefined} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.includes('/domains/move')) return json({ success: true, domain: DOMAINS[1] });
    if (url.includes('/domains') && method === 'PATCH') return json({ success: true, domain: DOMAINS[0] });
    if (url.includes('/domains')) return json({ success: true, domains: DOMAINS });
    if (url.includes('/glossary') && method === 'POST') return json({ success: true, term: TERMS[0] });
    if (url.includes('/glossary')) return json({ success: true, terms: TERMS });
    if (url.includes('/organize')) return new Response(JSON.stringify({ success: true, runId: 31, jobId: 'j' }), { status: 201 });
    if (url.includes('/settings')) return json({ success: true, settings: DEFAULT_DB_ENRICHMENT_SETTINGS });
    if (url.includes('/index') && method === 'POST') return new Response(JSON.stringify({ success: true, runId: 41, jobId: 7 }), { status: 201 });
    if (url.includes('/index')) return json({ success: true, status: INDEX_STATUS });
    if (url.includes('/search')) return json({ success: true, mode: 'hybrid', hits: SEARCH_HITS });
    if (url.includes('/runs')) return json({ success: true, items: [] });
    if (url.includes('/api/verified-queries/') && method === 'DELETE') return json({ success: true });
    if (url.includes('/api/verified-queries')) return json({ success: true, items: VERIFIED, totalCount: VERIFIED.length });
    return json({ success: true });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('#112 Phase 4c — filters', () => {
  it('leaves removed domains out and finds a domain by one of its objects', () => {
    expect(filterDomains(DOMAINS, '').map((entry) => entry.key)).toEqual(['orders', 'billing']);
    expect(filterDomains(DOMAINS, 'v_order').map((entry) => entry.key)).toEqual(['orders']);
    expect(filterDomains(DOMAINS, 'business').map((entry) => entry.key)).toEqual(['orders', 'billing']);
  });

  it('leaves removed terms out, finds one by another word, and sorts by the word', () => {
    expect(filterTerms(TERMS, '').map((entry) => entry.term)).toEqual(['Customer', 'Quantity']);
    expect(filterTerms(TERMS, 'QTY').map((entry) => entry.term)).toEqual(['Quantity']);
  });

  it('reads other words one per line, without blanks or repeats', () => {
    expect(parseSynonyms(' qty \n\nQty\namount\n')).toEqual(['qty', 'amount']);
  });
});

describe('#112 Phase 4c — the domains, glossary and export tab', () => {
  it('lists the domains in use and confirms one the engine made', async () => {
    renderTab();
    await waitFor(() => expect(screen.getAllByText('Orders').length).toBeGreaterThan(0));
    expect(screen.queryByText('Old stuff')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Orders')[0]);
    const dialog = await screen.findByTestId('db-enrichment-domain-dialog');
    expect(within(dialog).getByText('order_lines')).toBeInTheDocument();
    fireEvent.click(screen.getByText('dbEnrichment.organize.domain.confirm'));
    await waitFor(() => expect(sent('PATCH')).toHaveLength(1));
    expect(sent('PATCH')[0].body).toEqual({ dataSourceId: 'ds-1', id: 1, status: 'verified' });
  });

  it('renames a domain and moves an object into another domain', async () => {
    renderTab();
    await waitFor(() => expect(screen.getAllByText('Orders').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Orders')[0]);
    const dialog = await screen.findByTestId('db-enrichment-domain-dialog');
    fireEvent.click(within(dialog).getAllByLabelText('dbEnrichment.organize.domain.moveAria')[0]);
    fireEvent.click(await screen.findByRole('option', { name: 'Billing' }));
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0].body).toEqual({ dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'order_lines', domainKey: 'billing' });
    fireEvent.change(within(dialog).getAllByRole('textbox')[0], { target: { value: 'Sales orders' } });
    fireEvent.click(screen.getByText('dbEnrichment.settings.save'));
    await waitFor(() => expect(sent('PATCH')).toHaveLength(1));
    expect(sent('PATCH')[0].body).toEqual({ dataSourceId: 'ds-1', id: 1, name: 'Sales orders', description: 'Orders of the business.' });
  });

  it('starts grouping again in the background', async () => {
    renderTab();
    fireEvent.click(screen.getByText('dbEnrichment.organize.regroup'));
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0]).toMatchObject({ url: expect.stringContaining('/api/db-enrichment/organize'), body: { dataSourceId: 'ds-1' } });
  });

  it('adds a glossary term with its other words', async () => {
    renderTab();
    fireEvent.click(screen.getByText('dbEnrichment.export.glossaryTitle'));
    await waitFor(() => expect(screen.getAllByText('Customer').length).toBeGreaterThan(0));
    expect(screen.queryByText('Gone')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByText('dbEnrichment.organize.term.add')[0]);
    const dialog = await screen.findByTestId('db-enrichment-term-dialog');
    const [word, meaning, others] = within(dialog).getAllByRole('textbox');
    fireEvent.change(word, { target: { value: 'Invoice' } });
    fireEvent.change(meaning, { target: { value: 'A bill sent to a customer.' } });
    fireEvent.change(others, { target: { value: 'bill\ninv' } });
    const add = screen.getAllByText('dbEnrichment.organize.term.add');
    fireEvent.click(add[add.length - 1]);
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0].body).toEqual({ dataSourceId: 'ds-1', term: 'Invoice', definition: 'A bill sent to a customer.', synonyms: ['bill', 'inv'] });
  });

  it('shows the export files in the knowledge language', async () => {
    renderTab();
    fireEvent.click(screen.getByText('dbEnrichment.organize.exportView'));
    const panel = await screen.findByTestId('db-enrichment-export-panel');
    expect(within(panel).getByText('dbEnrichment.docs.saveAsWord')).toBeInTheDocument();
    await waitFor(() => expect(within(panel).getByTestId('db-enrichment-export-translation'))
      .toHaveTextContent('dbEnrichment.organize.export.knowledgeLanguage'));
  });
});

describe('#112 Phase 5a — search index view', () => {
  it('names a hit by its object, column or term', () => {
    expect(searchHitName(SEARCH_HITS[0] as never)).toBe('orders.total');
    expect(searchHitName(SEARCH_HITS[1] as never)).toBe('Invoice');
  });

  it('shows the index state, starts an update, and lists what a search finds', async () => {
    renderTab();
    fireEvent.click(await screen.findByRole('radio', { name: /dbEnrichment\.index\.view/ }));
    expect(await screen.findByText('multilingual-e5-small')).toBeInTheDocument();
    expect(screen.getByText('dbEnrichment.index.modelState.ready')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /dbEnrichment\.index\.update/ }));
    await waitFor(() => expect(sent('POST').some((call) => call.url.includes('/api/db-enrichment/index') && call.body.dataSourceId === 'ds-1')).toBe(true));

    fireEvent.change(screen.getByLabelText('dbEnrichment.index.searchPlaceholder'), { target: { value: 'order amount' } });
    expect(await screen.findByText('orders.total', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('Invoice')).toBeInTheDocument();
    expect(screen.getByTestId('db-enrichment-search-mode')).toHaveTextContent('dbEnrichment.index.mode.hybrid');
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/db-enrichment/search?dataSourceId=ds-1&q=order%20amount'))).toBe(true);
  });
});

describe('#112 Phase 5c — verified queries', () => {
  it('keeps this data source\'s SQL answers and finds one by its SQL', () => {
    expect(filterVerifiedSqlQueries(VERIFIED as never, 'ds-1', '').map((item) => item.id)).toEqual([5]);
    expect(filterVerifiedSqlQueries(VERIFIED as never, 'ds-1', 'customer_id').map((item) => item.id)).toEqual([5]);
    expect(filterVerifiedSqlQueries(VERIFIED as never, 'ds-1', 'nothing')).toEqual([]);
  });

  it('lists them in their own view and removes one after confirming', async () => {
    renderTab();
    fireEvent.click(await screen.findByRole('radio', { name: /dbEnrichment\.verifiedQueries\.title/ }));
    const list = await screen.findByTestId('db-enrichment-verified-queries');
    expect(await within(list).findByText('open orders per customer')).toBeInTheDocument();
    expect(within(list).queryByText('other database')).not.toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: 'dataStudio.verifiedQueries.delete' }));
    expect(await screen.findByText('dataStudio.verifiedQueries.deleteQuestion')).toBeInTheDocument();
    const deleteButtons = screen.getAllByRole('button', { name: /dataStudio\.verifiedQueries\.delete/ });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]);
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/api/verified-queries/5') && (init as RequestInit)?.method === 'DELETE')).toBe(true));
  });
});
