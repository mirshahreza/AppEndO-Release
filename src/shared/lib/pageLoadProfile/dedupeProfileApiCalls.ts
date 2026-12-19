import type { PageLoadProfileApiCall } from './types';

const PROFILE_API_DEDUPE_WINDOW_MS = 50;

const hasServerData = (call: PageLoadProfileApiCall): boolean => call.server != null;

const preferProfileApiCall = (
  current: PageLoadProfileApiCall,
  incoming: PageLoadProfileApiCall,
): PageLoadProfileApiCall => {
  if (hasServerData(incoming) && !hasServerData(current)) {
    return incoming;
  }
  if (hasServerData(current) && !hasServerData(incoming)) {
    return current;
  }
  return incoming;
};

export const profileApiCallsMatch = (
  left: PageLoadProfileApiCall,
  right: PageLoadProfileApiCall,
  windowMs = PROFILE_API_DEDUPE_WINDOW_MS,
): boolean => (
  left.path === right.path
  && Math.abs(left.startedAtMs - right.startedAtMs) <= windowMs
  && Math.abs(left.finishedAtMs - right.finishedAtMs) <= windowMs
);

/** Collapse ring-buffer and resource-timing copies of the same request. */
export const dedupeProfileApiCalls = (
  calls: readonly PageLoadProfileApiCall[],
): PageLoadProfileApiCall[] => {
  const merged: PageLoadProfileApiCall[] = [];
  for (const call of calls) {
    const index = merged.findIndex((existing) => profileApiCallsMatch(existing, call));
    if (index < 0) {
      merged.push(call);
      continue;
    }
    merged[index] = preferProfileApiCall(merged[index]!, call);
  }
  return merged.sort((left, right) => left.startedAtMs - right.startedAtMs);
};
