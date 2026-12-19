import { describe, expect, it } from 'vitest';
import { computePageLoadProfileTotals } from '../computeTotals';
import {
  callCountsTowardLoadSession,
  scopeSnapshotToNavigation,
} from '../navigationScope';
import type { PageLoadProfileApiCall } from '../types';
import type { PageLoadProfileSnapshot } from '../types';

describe('scopeSnapshotToNavigation', () => {
  it('drops API calls from the previous page load', () => {
    const snapshot: PageLoadProfileSnapshot = {
      pathname: '/studio/roles',
      pageKey: 'roles',
      startedAtMs: 5000,
      navigationPendingAtMs: 4980,
      pathnameCommittedAtMs: 5000,
      firstApiAtMs: 1000,
      lastApiAtMs: 9000,
      shellReadyAtMs: 6200,
      revealedAtMs: 6300,
      apiCalls: [
        {
          path: '/api/users',
          durationMs: 400,
          requestId: null,
          startedAtMs: 1000,
          finishedAtMs: 1400,
          server: null,
        },
        {
          path: '/api/roles',
          durationMs: 120,
          requestId: null,
          startedAtMs: 5100,
          finishedAtMs: 5220,
          server: null,
        },
      ],
    };
    const scoped = scopeSnapshotToNavigation(snapshot);
    expect(scoped.apiCalls.map((call) => call.path)).toEqual(['/api/roles']);
    const totals = computePageLoadProfileTotals(snapshot);
    expect(totals.wallClockMs).toBeLessThan(2000);
    expect(totals.wallClockMs).toBe(1320);
  });

  it('drops inbox-style polls after shell reveal from wall clock', () => {
    const snapshot: PageLoadProfileSnapshot = {
      pathname: '/q/shop/members-montadhemin',
      pageKey: 'vertical-members-montadhemin',
      startedAtMs: 10_000,
      navigationPendingAtMs: 10_000,
      pathnameCommittedAtMs: 10_050,
      firstApiAtMs: 10_200,
      lastApiAtMs: 130_000,
      shellReadyAtMs: 15_800,
      revealedAtMs: 16_000,
      apiCalls: [
        {
          path: '/api/vertical-product/members/list',
          durationMs: 2_400,
          requestId: null,
          startedAtMs: 10_200,
          finishedAtMs: 12_600,
          server: null,
        },
        {
          path: '/api/personal-inbox/summary',
          durationMs: 180,
          requestId: null,
          startedAtMs: 20_000,
          finishedAtMs: 20_180,
          server: null,
        },
        {
          path: '/api/personal-inbox/summary',
          durationMs: 200,
          requestId: null,
          startedAtMs: 80_000,
          finishedAtMs: 80_200,
          server: null,
        },
        {
          path: '/api/personal-inbox/summary',
          durationMs: 220,
          requestId: null,
          startedAtMs: 129_800,
          finishedAtMs: 130_000,
          server: null,
        },
      ],
    };
    const scoped = scopeSnapshotToNavigation(snapshot);
    expect(scoped.apiCalls.map((call) => call.path)).toEqual(['/api/vertical-product/members/list']);
    const totals = computePageLoadProfileTotals(snapshot);
    expect(totals.wallClockMs).toBeLessThan(7_000);
    expect(totals.apiPhaseWallMs).toBe(2_400);
    expect(totals.networkFetchSumMs).toBe(2_400);
  });

  it('still records navigation APIs after shellReady until reveal', () => {
    const snapshot: PageLoadProfileSnapshot = {
      pathname: '/studio/demo',
      pageKey: 'demo',
      startedAtMs: 1_000,
      navigationPendingAtMs: 1_000,
      pathnameCommittedAtMs: 1_050,
      firstApiAtMs: null,
      lastApiAtMs: null,
      shellReadyAtMs: 1_200,
      revealedAtMs: null,
      apiCalls: [],
    };
    const gridCall: PageLoadProfileApiCall = {
      path: '/api/data/list',
      durationMs: 400,
      requestId: null,
      startedAtMs: 1_300,
      finishedAtMs: 1_700,
      server: null,
    };
    expect(callCountsTowardLoadSession(snapshot, gridCall)).toBe(true);
  });
});
