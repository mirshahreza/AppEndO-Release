import type { PageLoadProfileApiCall, PageLoadProfileSnapshot } from './types';

/** Small slack so a fetch started just before route commit still counts for this navigation. */
export const NAV_API_SLACK_MS = 150;

/**
 * Slack after shell-ready / reveal — in-flight requests that started just before
 * the cover exits still count; inbox poll and other background fetches do not.
 */
const INITIAL_LOAD_API_GRACE_MS = 100;

export const navigationAnchorMs = (snapshot: PageLoadProfileSnapshot): number => (
  snapshot.navigationPendingAtMs
  ?? snapshot.pathnameCommittedAtMs
  ?? snapshot.startedAtMs
);

const callBelongsToNavigation = (
  snapshot: PageLoadProfileSnapshot,
  call: PageLoadProfileApiCall,
): boolean => call.startedAtMs >= navigationAnchorMs(snapshot) - NAV_API_SLACK_MS;

/** Whether a call belongs in the initial page-load profile (metrics export). */
const callBelongsToInitialLoad = (
  snapshot: PageLoadProfileSnapshot,
  call: PageLoadProfileApiCall,
): boolean => {
  if (!callBelongsToNavigation(snapshot, call)) {
    return false;
  }
  if (snapshot.revealedAtMs == null) {
    return true;
  }
  return call.startedAtMs <= snapshot.revealedAtMs + INITIAL_LOAD_API_GRACE_MS;
};

/** Live session: navigation-scoped calls until the shell finishes this navigation. */
export const callCountsTowardLoadSession = (
  snapshot: PageLoadProfileSnapshot,
  call: PageLoadProfileApiCall,
): boolean => {
  if (snapshot.revealedAtMs != null) {
    return false;
  }
  return callBelongsToNavigation(snapshot, call);
};

const recomputeApiCallMarkers = (
  apiCalls: PageLoadProfileApiCall[],
): { firstApiAtMs: number | null; lastApiAtMs: number | null } => {
  if (apiCalls.length === 0) {
    return { firstApiAtMs: null, lastApiAtMs: null };
  }
  return {
    firstApiAtMs: Math.min(...apiCalls.map((call) => call.startedAtMs)),
    lastApiAtMs: Math.max(...apiCalls.map((call) => call.finishedAtMs)),
  };
};

export const scopeSnapshotToNavigation = (
  snapshot: PageLoadProfileSnapshot,
): PageLoadProfileSnapshot => {
  const apiCalls = snapshot.apiCalls
    .filter((call) => callBelongsToInitialLoad(snapshot, call))
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  const { firstApiAtMs, lastApiAtMs } = recomputeApiCallMarkers(apiCalls);
  const anchor = navigationAnchorMs(snapshot);
  return {
    ...snapshot,
    startedAtMs: anchor,
    apiCalls,
    firstApiAtMs,
    lastApiAtMs,
  };
};
