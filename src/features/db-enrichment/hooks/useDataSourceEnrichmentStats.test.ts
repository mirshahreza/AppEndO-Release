import { describe, expect, it } from 'vitest';
import type { DbEnrichmentMetrics, DbEnrichmentRun } from '../../../shared/api/contracts/db-enrichment';
import { deriveDataSourceEnrichmentStats } from './useDataSourceEnrichmentStats';

const completedRun: DbEnrichmentRun = {
  id: 1,
  dataSourceId: 'ds-1',
  scope: 'FULL',
  mode: 'incremental',
  status: 'completed',
  stage: 'finish',
  jobId: 9,
  modelId: 'gpt-test',
  tablesTotal: 10,
  tablesProcessed: 10,
  columnsResolved: 4,
  columnsAmbiguous: 2,
  questionsCreated: 3,
  overallConfidence: 0.3,
  resourceStatus: [],
  progressLog: [],
  errorMessage: null,
  limits: null,
  pauseReason: null,
  resumedFromRunId: null,
  resumedByRunId: null,
  usage: [],
  startedAt: '2024-06-15T09:00:00.000Z',
  finishedAt: '2024-06-15T10:00:00.000Z',
  createdAt: '2024-06-15T09:00:00.000Z',
};

const metrics: DbEnrichmentMetrics = {
  dataSourceId: 'ds-1',
  readiness: 'usable',
  coverage: 0.75,
  confidence: 0.62,
  verified: 0.1,
  itemsTotal: 40,
  itemsDescribed: 30,
  itemsVerified: 4,
  itemsOutOfScope: 2,
  objectsTotal: 5,
  byObjectType: [],
  openQuestionCount: 2,
  blockingQuestionCount: 1,
  enrichedAt: '2024-06-15T10:00:00.000Z',
  lastRun: completedRun,
};

describe('deriveDataSourceEnrichmentStats', () => {
  it('takes coverage, confidence, verified share and questions from the server metrics', () => {
    const stats = deriveDataSourceEnrichmentStats(metrics);
    expect(stats.isReady).toBe(true);
    expect(stats.readiness).toBe('usable');
    expect(stats.coverage).toBe(0.75);
    expect(stats.confidence).toBe(0.62);
    expect(stats.verified).toBe(0.1);
    expect(stats.itemsDescribed).toBe(30);
    expect(stats.itemsTotal).toBe(40);
    expect(stats.openQuestionCount).toBe(2);
    expect(stats.enrichedAt).toBe('2024-06-15T10:00:00.000Z');
    expect(stats.columnsResolved).toBe(4);
    expect(stats.columnsAmbiguous).toBe(2);
  });

  it('is empty and not ready before the metrics arrive', () => {
    const stats = deriveDataSourceEnrichmentStats(undefined);
    expect(stats.isReady).toBe(false);
    expect(stats.readiness).toBe('empty');
    expect(stats.confidence).toBeNull();
    expect(stats.latestRun).toBeUndefined();
  });
});
