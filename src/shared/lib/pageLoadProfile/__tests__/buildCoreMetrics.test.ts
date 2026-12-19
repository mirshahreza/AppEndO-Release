import { describe, expect, it } from 'vitest';
import { buildPageLoadProfileCoreMetrics } from '../buildCoreMetrics';
import type { PageLoadProfileSnapshot } from '../types';

const snapshot = (): PageLoadProfileSnapshot => ({
  pathname: '/studio/demo',
  pageKey: 'demo',
  startedAtMs: 1000,
  navigationPendingAtMs: 980,
  pathnameCommittedAtMs: 1020,
  firstApiAtMs: 1100,
  lastApiAtMs: 1800,
  shellReadyAtMs: 2100,
  revealedAtMs: 2200,
  apiCalls: [
    {
      path: '/api/data/list',
      durationMs: 420,
      requestId: 'a',
      startedAtMs: 1100,
      finishedAtMs: 1520,
      server: {
        totalMs: 380,
        dbMs: 120,
        dbQueries: 2,
        applicationMs: 260,
        queries: [{ ms: 80, sql: 'SELECT 1', source: 'cp', rowCount: 1 }],
        sections: {
          database: {
            totalMs: 120,
            queryCount: 2,
            queries: [
              { ms: 80, sql: 'SELECT 1', source: 'cp', rowCount: 1 },
              { ms: 40, sql: 'SELECT 2', source: 'cp', rowCount: 3 },
            ],
          },
          application: { totalMs: 260 },
        },
      },
    },
    {
      path: '/api/boot',
      durationMs: 280,
      requestId: 'b',
      startedAtMs: 1200,
      finishedAtMs: 1480,
      server: {
        totalMs: 240,
        dbMs: 40,
        dbQueries: 1,
        applicationMs: 200,
        queries: [],
        sections: {
          database: {
            totalMs: 40,
            queryCount: 1,
            queries: [{ ms: 40, sql: 'SELECT boot', source: 'cp', rowCount: 0 }],
          },
          application: { totalMs: 200 },
        },
      },
    },
  ],
});

describe('buildPageLoadProfileCoreMetrics', () => {
  it('exposes client wall clock, server handler sum, and ordered queries', () => {
    const metrics = buildPageLoadProfileCoreMetrics(snapshot());
    expect(metrics.clientMs).toBeGreaterThanOrEqual(2200 - 980);
    expect(metrics.serverMs).toBe(620);
    expect(metrics.databaseQueries).toHaveLength(3);
    expect(metrics.databaseQueries[0]?.sql).toBe('SELECT 1');
    expect(metrics.databaseQueries[2]?.apiPath).toBe('/api/boot');
    expect(metrics.isComplete).toBe(true);
  });
});