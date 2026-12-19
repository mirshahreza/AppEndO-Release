import { drainPageLoadProfileApiRingSince } from './apiRingBuffer';
import { apiPathFromResourceUrl } from './httpApiPath';
import { reconcileSnapshotWithResourceTiming } from './reconcileResourceTiming';
import { normalizeProfilePath } from './normalizeProfilePath';
import { dedupeProfileApiCalls } from './dedupeProfileApiCalls';
import type { PageLoadProfileApiCall, PageLoadProfileSnapshot } from './types';

const RECENT_MS = 120_000;

const nowMs = (): number => (
  typeof performance !== 'undefined' ? performance.now() : Date.now()
);

/** Backfill only the first load burst — exclude long-gap background polls (e.g. inbox summary). */
const INITIAL_BURST_WINDOW_MS = 30_000;
const INITIAL_BURST_MAX_GAP_MS = 3_000;

const clusterInitialApiCalls = (
  apiCalls: PageLoadProfileApiCall[],
): PageLoadProfileApiCall[] => {
  if (apiCalls.length === 0) {
    return [];
  }
  const sorted = [...apiCalls].sort((a, b) => a.startedAtMs - b.startedAtMs);
  const firstStarted = sorted[0]!.startedAtMs;
  const clustered: PageLoadProfileApiCall[] = [];
  let lastFinished = firstStarted;
  for (const call of sorted) {
    if (call.startedAtMs > firstStarted + INITIAL_BURST_WINDOW_MS) {
      break;
    }
    if (clustered.length > 0 && call.startedAtMs - lastFinished > INITIAL_BURST_MAX_GAP_MS) {
      break;
    }
    clustered.push(call);
    lastFinished = Math.max(lastFinished, call.finishedAtMs);
  }
  return clustered;
};

export const mergeRecentApiCallsForProfiling = (
  sinceMs: number,
  includeRing = true,
): PageLoadProfileApiCall[] => {
  const ringCalls = includeRing ? drainPageLoadProfileApiRingSince(sinceMs) : [];
  const resourceCalls = callsFromResourceTiming(sinceMs);
  return dedupeProfileApiCalls([...ringCalls, ...resourceCalls]);
};

const callsFromResourceTiming = (sinceMs: number): PageLoadProfileApiCall[] => {
  if (typeof performance === 'undefined') {
    return [];
  }
  const calls: PageLoadProfileApiCall[] = [];
  for (const entry of performance.getEntriesByType('resource')) {
    const resource = entry as PerformanceResourceTiming;
    const finishedAtMs = resource.startTime + resource.duration;
    if (finishedAtMs < sinceMs) {
      continue;
    }
    const path = apiPathFromResourceUrl(resource.name);
    if (!path) {
      continue;
    }
    calls.push({
      path,
      durationMs: Math.max(0, Math.round(resource.duration)),
      requestId: null,
      server: null,
      startedAtMs: resource.startTime,
      finishedAtMs,
    });
  }
  return calls.sort((a, b) => a.startedAtMs - b.startedAtMs);
};

export const buildPageLoadProfileSnapshotFromBrowser = (
  pathname: string,
  pageKey: string | null,
  recentWindowMs: number = RECENT_MS,
): PageLoadProfileSnapshot | null => {
  const now = nowMs();
  const since = now - Math.min(RECENT_MS, Math.max(5_000, recentWindowMs));
  const apiCalls = clusterInitialApiCalls(mergeRecentApiCallsForProfiling(since));
  if (apiCalls.length === 0) {
    return null;
  }

  const startedAtMs = Math.min(...apiCalls.map((call) => call.startedAtMs));
  const lastApiAtMs = Math.max(...apiCalls.map((call) => call.finishedAtMs));
  const end = lastApiAtMs;

  const draft: PageLoadProfileSnapshot = {
    pathname: normalizeProfilePath(pathname),
    pageKey: pageKey?.trim() || null,
    startedAtMs,
    navigationPendingAtMs: null,
    pathnameCommittedAtMs: startedAtMs,
    firstApiAtMs: startedAtMs,
    lastApiAtMs,
    shellReadyAtMs: end,
    revealedAtMs: end,
    apiCalls,
  };

  return reconcileSnapshotWithResourceTiming(draft);
};
