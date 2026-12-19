import { computePageLoadProfileTotals } from './computeTotals';
import { scopeSnapshotToNavigation } from './navigationScope';
import { reconcileSnapshotWithResourceTiming } from './reconcileResourceTiming';
import type { PageLoadProfileDbQuery, PageLoadProfilePhaseRow, PageLoadProfileSnapshot } from './types';

const phaseDuration = (start: number | null, end: number | null): number | null => {
  if (start == null || end == null) {
    return null;
  }
  return Math.max(0, Math.round(end - start));
};

const collectSlowestScriptResourceMs = (sinceMs: number): number | null => {
  if (typeof performance === 'undefined') {
    return null;
  }
  let max = 0;
  for (const entry of performance.getEntriesByType('resource')) {
    const resource = entry as PerformanceResourceTiming;
    if (resource.startTime + 5 < sinceMs) {
      continue;
    }
    const isScript = resource.initiatorType === 'script'
      || /\.m?js(\?|$)/i.test(resource.name);
    if (!isScript) {
      continue;
    }
    if (resource.duration > max) {
      max = resource.duration;
    }
  }
  return max > 0 ? Math.round(max) : null;
};

const collectAllDbQueries = (snapshot: PageLoadProfileSnapshot): PageLoadProfileDbQuery[] => {
  const rows: PageLoadProfileDbQuery[] = [];
  for (const call of snapshot.apiCalls) {
    if (call.server?.queries?.length) {
      rows.push(...call.server.queries);
    }
  }
  return rows.sort((a, b) => b.ms - a.ms);
};

export const buildPageLoadProfilePhaseRows = (
  rawSnapshot: PageLoadProfileSnapshot,
): PageLoadProfilePhaseRow[] => {
  const snapshot = reconcileSnapshotWithResourceTiming(scopeSnapshotToNavigation(rawSnapshot));
  const totals = computePageLoadProfileTotals(rawSnapshot);
  const origin = snapshot.startedAtMs;
  const committed = snapshot.pathnameCommittedAtMs ?? origin;
  const firstApi = snapshot.firstApiAtMs;
  const lastApi = snapshot.lastApiAtMs;
  const shellReady = snapshot.shellReadyAtMs;
  const revealed = snapshot.revealedAtMs;

  const apiWallMs = snapshot.apiCalls.reduce((max, call) => Math.max(max, call.durationMs), 0);
  const serverDbQueries = snapshot.apiCalls.reduce(
    (sum, call) => sum + (call.server?.dbQueries ?? 0),
    0,
  );

  const jsChunkMs = collectSlowestScriptResourceMs(origin);
  const reactShellMs = phaseDuration(lastApi ?? committed, shellReady);
  const coverExitMs = shellReady != null && revealed != null
    ? phaseDuration(shellReady, revealed)
    : null;

  return [
    {
      id: 'nav-click',
      label: 'Navigation click → route commit',
      durationMs: phaseDuration(origin, snapshot.navigationPendingAtMs ?? committed),
    },
    {
      id: 'route-first-api',
      label: 'Route commit → first API',
      durationMs: phaseDuration(committed, firstApi),
    },
    {
      id: 'api-span',
      label: 'First → last API in load (wall)',
      durationMs: totals.apiPhaseWallMs > 0 ? totals.apiPhaseWallMs : null,
      detail: snapshot.apiCalls.length > 0 ? `${snapshot.apiCalls.length} calls` : undefined,
    },
    {
      id: 'api-network',
      label: 'Slowest API (network)',
      durationMs: snapshot.apiCalls.length > 0 ? apiWallMs : null,
      detail: snapshot.apiCalls.length > 0 ? `${totals.networkFetchSumMs} ms Σ fetch` : undefined,
    },
    {
      id: 'server-handler',
      label: 'Server handler (sum)',
      durationMs: totals.serverHandlerSumMs > 0 ? totals.serverHandlerSumMs : null,
    },
    {
      id: 'server-db',
      label: 'Database time (sum)',
      durationMs: totals.serverDbSumMs > 0 ? totals.serverDbSumMs : null,
      detail: serverDbQueries > 0 ? `${serverDbQueries} queries` : undefined,
    },
    {
      id: 'js-chunks',
      label: 'JS chunks (slowest script resource)',
      durationMs: jsChunkMs,
    },
    {
      id: 'react-shell',
      label: 'React / shell (last API → DOM quiet)',
      durationMs: reactShellMs,
    },
    {
      id: 'cover-exit',
      label: 'DOM quiet → visible (cover exit)',
      durationMs: coverExitMs,
    },
    {
      id: 'total',
      label: 'Total (wall clock)',
      durationMs: totals.wallClockMs,
    },
  ];
};

const CLIENT_COLUMN_PHASE_IDS = new Set([
  'nav-click',
  'route-first-api',
  'api-network',
  'js-chunks',
  'react-shell',
  'cover-exit',
]);

const SERVER_COLUMN_PHASE_IDS = new Set([
  'api-span',
  'server-handler',
  'server-db',
]);

export const splitPageLoadProfilePhaseRows = (
  rows: PageLoadProfilePhaseRow[],
): { client: PageLoadProfilePhaseRow[]; server: PageLoadProfilePhaseRow[] } => ({
  client: rows.filter((row) => CLIENT_COLUMN_PHASE_IDS.has(row.id)),
  server: rows.filter((row) => SERVER_COLUMN_PHASE_IDS.has(row.id)),
});

export const formatProfileDurationMs = (durationMs: number | null): string => {
  if (durationMs == null) {
    return '—';
  }
  if (durationMs >= 10_000) {
    return `${(durationMs / 1000).toFixed(2)} s`;
  }
  return `${durationMs} ms`;
};
