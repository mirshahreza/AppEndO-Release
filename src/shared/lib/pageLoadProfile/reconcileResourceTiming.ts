import { apiPathFromResourceUrl } from './httpApiPath';
import { NAV_API_SLACK_MS, navigationAnchorMs } from './navigationScope';
import { dedupeProfileApiCalls, profileApiCallsMatch } from './dedupeProfileApiCalls';
import type { PageLoadProfileApiCall, PageLoadProfileSnapshot } from './types';

const windowStartForSnapshot = (snapshot: PageLoadProfileSnapshot): number => (
  navigationAnchorMs(snapshot) - NAV_API_SLACK_MS
);

/** Merge browser PerformanceResourceTiming rows for /api/ calls missing from the manual log. */
export const reconcileSnapshotWithResourceTiming = (
  snapshot: PageLoadProfileSnapshot,
): PageLoadProfileSnapshot => {
  if (typeof performance === 'undefined') {
    return snapshot;
  }

  const windowStart = windowStartForSnapshot(snapshot);
  const windowEnd = snapshot.revealedAtMs
    ?? snapshot.lastApiAtMs
    ?? performance.now();
  const merged: PageLoadProfileApiCall[] = [...snapshot.apiCalls];

  for (const entry of performance.getEntriesByType('resource')) {
    const resource = entry as PerformanceResourceTiming;
    const finishedAtMs = resource.startTime + resource.duration;
    if (resource.startTime < windowStart || finishedAtMs > windowEnd + 200) {
      continue;
    }
    const path = apiPathFromResourceUrl(resource.name);
    if (!path) {
      continue;
    }
    const durationMs = Math.max(0, Math.round(resource.duration));
    const candidate: PageLoadProfileApiCall = {
      path,
      durationMs,
      requestId: null,
      server: null,
      startedAtMs: resource.startTime,
      finishedAtMs,
    };
    if (merged.some((call) => profileApiCallsMatch(call, candidate))) {
      continue;
    }
    merged.push(candidate);
  }

  const apiCalls = dedupeProfileApiCalls(merged);

  const firstApiAtMs = apiCalls.length > 0
    ? Math.min(...apiCalls.map((call) => call.startedAtMs))
    : snapshot.firstApiAtMs;
  const lastApiAtMs = apiCalls.length > 0
    ? Math.max(...apiCalls.map((call) => call.finishedAtMs))
    : snapshot.lastApiAtMs;

  return {
    ...snapshot,
    apiCalls,
    firstApiAtMs: firstApiAtMs ?? snapshot.firstApiAtMs,
    lastApiAtMs: lastApiAtMs ?? snapshot.lastApiAtMs,
  };
};
