// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentKnowledge,
  type DbEnrichmentMetrics,
  type DbEnrichmentObjectSummary,
  type DbEnrichmentRun,
} from '../../../shared/api/contracts/db-enrichment';
import { dbEnrichmentQueryKeys } from '../../../shared/api/queries/dbEnrichment';

// Keys come back as they are, so the assertions name the key each label uses.
vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useOptionalCultureT: () => (key: string) => key,
}));
import { DbEnrichmentOverviewTab } from '../components/DbEnrichmentOverviewTab';
import { DbEnrichmentRunsTab } from '../components/DbEnrichmentRunsTab';
import { DbEnrichmentExplorerTab } from '../components/DbEnrichmentExplorerTab';
import { DbEnrichmentSettingsModal } from '../components/DbEnrichmentSettingsModal';

const DATA_SOURCE = { id: 'ds-1', name: 'Main DB', type: 'SQL Server' } as unknown as DataSourceRecord;

const RUN: DbEnrichmentRun = {
  id: 7,
  dataSourceId: 'ds-1',
  scope: 'FULL',
  mode: 'incremental',
  status: 'completed',
  stage: 'finish',
  jobId: 3,
  modelId: null,
  tablesTotal: 2,
  tablesProcessed: 2,
  columnsResolved: 4,
  columnsAmbiguous: 1,
  questionsCreated: 1,
  overallConfidence: 0.7,
  resourceStatus: [
    { resource: 'catalog', state: 'used', count: 3 },
    { resource: 'definitions', state: 'partial', reason: 'no_permission', count: 1 },
    { resource: 'llm', state: 'skipped', reason: 'no_model' },
  ],
  progressLog: [{ at: '2026-12-19T10:00:00Z', message: 'Harvested 3 object(s).' }],
  errorMessage: null,
  limits: null,
  pauseReason: null,
  resumedFromRunId: null,
  resumedByRunId: null,
  usage: [],
  startedAt: '2026-12-19T10:00:00Z',
  finishedAt: '2026-12-19T10:01:05Z',
  createdAt: '2026-12-19T10:00:00Z',
};

const METRICS: DbEnrichmentMetrics = {
  dataSourceId: 'ds-1',
  readiness: 'usable',
  coverage: 0.75,
  confidence: 0.66,
  verified: 0.25,
  itemsTotal: 8,
  itemsDescribed: 6,
  itemsVerified: 2,
  itemsOutOfScope: 1,
  objectsTotal: 3,
  byObjectType: [{ objectType: 'TABLE', total: 2, described: 2, outOfScope: 1 }],
  openQuestionCount: 2,
  blockingQuestionCount: 1,
  enrichedAt: '2026-12-19T10:01:05Z',
  lastRun: RUN,
};

const OBJECTS: DbEnrichmentObjectSummary[] = [
  { objectType: 'TABLE', objectName: 'orders', tablePurpose: 'Customer purchases.', tableConfidence: 0.8, status: 'inferred', importance: 0.9, rowCount: 50000, childCount: 4, childDescribedCount: 3 },
  { objectType: 'PROCEDURE', objectName: 'usp_close', tablePurpose: null, tableConfidence: null, status: 'pending', importance: 0.1, rowCount: null, childCount: 1, childDescribedCount: 0 },
];

const ORDERS: DbEnrichmentKnowledge = {
  dataSourceId: 'ds-1',
  objectType: 'TABLE',
  objectName: 'orders',
  tablePurpose: 'Customer purchases.',
  tableConfidence: 0.8,
  status: 'inferred',
  importance: 0.9,
  rowCount: 50000,
  definition: null,
  parentObject: null,
  existingComment: null,
  dependsOn: [],
  usedBy: [{ objectType: 'PROCEDURE', objectName: 'usp_close' }],
  columns: [{
    columnName: 'state', dataType: 'int', meaning: 'Order state.', confidence: 0.7, confidenceBasis: 'value_sampled', status: 'inferred',
    valueGlossary: [{ value: '1', meaning: 'open' }],
    profile: { rowsSampled: 100, nullRatio: 0, distinctCount: 3, minLength: null, maxLength: null, category: 'code', patterns: [], personal: false },
  }],
  parameters: [],
  relations: [{ fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id', intent: 'The buyer.', confidence: 1, source: 'declared' }],
  definitionHash: 'h',
};

const renderSeeded = (ui: React.ReactElement, seed: (client: QueryClient) => void) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  seed(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

beforeAll(() => {
  // The settings dialog asks for the AI model list; no server in this test.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 500 })));
});

afterEach(() => cleanup());

describe('DB Enrichment tabs', () => {
  it('overview shows readiness, the three numbers and the last run sources', () => {
    renderSeeded(
      <DbEnrichmentOverviewTab dataSource={DATA_SOURCE} onOpenConfidence={vi.fn()} onOpenQuestions={vi.fn()} />,
      (client) => client.setQueryData(dbEnrichmentQueryKeys.metrics('ds-1'), METRICS),
    );
    expect(screen.getByTestId('db-enrichment-readiness')).toHaveTextContent('dbEnrichment.readiness.usable');
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('66%')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    const sources = screen.getByTestId('db-enrichment-resource-status');
    expect(within(sources).getByText('dbEnrichment.resourceReason.noPermission')).toBeInTheDocument();
    expect(within(sources).getByText('dbEnrichment.resourceState.skipped')).toBeInTheDocument();
  });

  it('runs tab lists runs and shows the selected run log', () => {
    renderSeeded(
      <DbEnrichmentRunsTab dataSource={DATA_SOURCE} />,
      (client) => client.setQueryData(dbEnrichmentQueryKeys.runs('ds-1'), [RUN]),
    );
    expect(screen.getAllByText('dbEnrichment.runStatus.completed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1:05').length).toBeGreaterThan(0);
    expect(screen.getByText('Harvested 3 object(s).')).toBeInTheDocument();
  });

  it('runs tab shows a paused run with its reason, model use and a resume button', () => {
    const paused: DbEnrichmentRun = {
      ...RUN,
      id: 8,
      status: 'paused',
      pauseReason: 'cost',
      limits: { maxTokens: null, maxCost: 1, maxMinutes: null },
      usage: [
        { modelId: 'gpt-mini', calls: 12, inputTokens: 9000, outputTokens: 3000, cost: 0.6, currency: 'USD' },
        { modelId: 'gpt-pro', calls: 1, inputTokens: 800, outputTokens: 300, cost: 0.45, currency: 'USD' },
      ],
    };
    renderSeeded(
      <DbEnrichmentRunsTab dataSource={DATA_SOURCE} />,
      (client) => client.setQueryData(dbEnrichmentQueryKeys.runs('ds-1'), [paused]),
    );
    expect(screen.getAllByText('dbEnrichment.runStatus.paused').length).toBeGreaterThan(0);
    const usage = screen.getByTestId('db-enrichment-run-usage');
    expect(within(usage).getByText('gpt-mini')).toBeInTheDocument();
    expect(within(usage).getByText('gpt-pro')).toBeInTheDocument();
    expect(screen.getByText('dbEnrichment.resume').closest('button')).toBeEnabled();
  });

  it('explorer filters objects and opens the selected one', () => {
    renderSeeded(
      <DbEnrichmentExplorerTab dataSource={DATA_SOURCE} />,
      (client) => {
        client.setQueryData(dbEnrichmentQueryKeys.objects('ds-1'), OBJECTS);
        client.setQueryData(dbEnrichmentQueryKeys.object('ds-1', 'TABLE', 'orders'), ORDERS);
      },
    );
    expect(screen.getAllByText('usp_close').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText('orders')[0]);
    const detail = screen.getByTestId('db-enrichment-object-detail');
    expect(within(detail).getByText('Order state.')).toBeInTheDocument();
    expect(within(detail).getByText('1 = open')).toBeInTheDocument();
    expect(within(detail).getByText('customers.id')).toBeInTheDocument();
  });

  it('settings dialog shows the stored settings and refuses an invalid pattern', () => {
    renderSeeded(
      <DbEnrichmentSettingsModal dataSource={DATA_SOURCE} onClose={vi.fn()} />,
      (client) => client.setQueryData(dbEnrichmentQueryKeys.settings('ds-1'), DEFAULT_DB_ENRICHMENT_SETTINGS),
    );
    expect(screen.getByTestId('db-enrichment-settings')).toBeInTheDocument();
    const patterns = screen.getByLabelText('dbEnrichment.settings.outOfScope') as HTMLTextAreaElement;
    expect(patterns.value).toContain('^tmp_');
    fireEvent.change(patterns, { target: { value: '(broken' } });
    expect(screen.getByText('dbEnrichment.settings.save').closest('button')).toBeDisabled();
  });

  it('settings dialog saves the domain and export settings (#112 Phase 4c)', async () => {
    renderSeeded(
      <DbEnrichmentSettingsModal dataSource={DATA_SOURCE} onClose={vi.fn()} />,
      (client) => client.setQueryData(dbEnrichmentQueryKeys.settings('ds-1'), DEFAULT_DB_ENRICHMENT_SETTINGS),
    );
    fireEvent.change(screen.getByLabelText('dbEnrichment.settings.domains.ignoredNameTokens'), { target: { value: 'TBL\nvw\n\ntbl' } });
    fireEvent.click(screen.getByLabelText('dbEnrichment.settings.export.includeDefinitions'));
    const diagram = screen.getByLabelText('dbEnrichment.settings.export.diagramMaxTables');
    fireEvent.change(diagram, { target: { value: '9999' } });
    fireEvent.blur(diagram);
    fireEvent.click(screen.getByText('dbEnrichment.settings.save'));
    const fetchMock = vi.mocked(fetch);
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([, call]) => (call as RequestInit | undefined)?.method === 'PUT')!;
    const body = JSON.parse(String((init as RequestInit).body));
    const saved = body.settings ?? body;
    expect(saved.domains.ignoredNameTokens).toEqual(['tbl', 'vw']);
    expect(saved.export).toMatchObject({ includeDefinitions: false, diagramMaxTables: 500 });
  });
});
