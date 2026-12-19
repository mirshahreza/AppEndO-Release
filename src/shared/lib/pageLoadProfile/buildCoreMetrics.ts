import {
  buildPageLoadProfilePhaseRows,
  formatProfileDurationMs,
  splitPageLoadProfilePhaseRows,
} from './buildPhaseRows';
import { computePageLoadProfileTotals } from './computeTotals';
import { isHttpApiRequestPath } from './httpApiPath';
import { scopeSnapshotToNavigation } from './navigationScope';
import { PAGE_LOAD_PROFILE_COPY as COPY } from './pageLoadProfileCopy';
import type {
  PageLoadProfileDbQuery,
  PageLoadProfilePhaseRow,
  PageLoadProfileSnapshot,
} from './types';

export type PageLoadProfileDatabaseQueryRow = PageLoadProfileDbQuery & {
  apiPath: string;
  callOrder: number;
  queryIndex: number;
};

export type PageLoadProfileServerApiRow = {
  path: string;
  durationMs: number;
  serverMs: number | null;
  callOrder: number;
};

export type PageLoadProfileCoreMetrics = {
  clientMs: number;
  serverMs: number;
  serverDbMs: number;
  clientPhases: PageLoadProfilePhaseRow[];
  serverPhases: PageLoadProfilePhaseRow[];
  serverApiCalls: PageLoadProfileServerApiRow[];
  databaseQueries: PageLoadProfileDatabaseQueryRow[];
  isComplete: boolean;
  headline: string;
};

const collectDatabaseQueries = (
  snapshot: PageLoadProfileSnapshot,
): PageLoadProfileDatabaseQueryRow[] => {
  const apiCalls = [...snapshot.apiCalls]
    .filter((call) => isHttpApiRequestPath(call.path))
    .sort((a, b) => a.startedAtMs - b.startedAtMs);

  const rows: PageLoadProfileDatabaseQueryRow[] = [];
  apiCalls.forEach((call, callOrder) => {
    const queries = call.server?.sections.database.queries ?? call.server?.queries ?? [];
    queries.forEach((query, queryIndex) => {
      rows.push({
        ...query,
        apiPath: call.path,
        callOrder,
        queryIndex,
      });
    });
  });
  return rows;
};

const collectServerApiCalls = (
  snapshot: PageLoadProfileSnapshot,
): PageLoadProfileServerApiRow[] => {
  const apiCalls = [...snapshot.apiCalls]
    .filter((call) => isHttpApiRequestPath(call.path))
    .sort((a, b) => a.startedAtMs - b.startedAtMs);

  return apiCalls.map((call, callOrder) => ({
    path: call.path,
    durationMs: call.durationMs,
    serverMs: call.server?.totalMs ?? null,
    callOrder,
  }));
};

const resolveHeadline = (wallClockMs: number, isComplete: boolean): string => {
  if (!isComplete) {
    return COPY.headlineInProgress;
  }
  if (wallClockMs >= 3000) {
    return COPY.headlineSlow;
  }
  if (wallClockMs >= 1200) {
    return COPY.headlineModerate;
  }
  return COPY.headlineFast;
};

/**
 * Operator-facing load profile: client wait, server processing sum, and each DB query in order.
 */
export const buildPageLoadProfileCoreMetrics = (
  rawSnapshot: PageLoadProfileSnapshot,
): PageLoadProfileCoreMetrics => {
  const snapshot = scopeSnapshotToNavigation(rawSnapshot);
  const totals = computePageLoadProfileTotals(snapshot);
  const phaseSplit = splitPageLoadProfilePhaseRows(
    buildPageLoadProfilePhaseRows(rawSnapshot),
  );

  return {
    clientMs: totals.wallClockMs,
    serverMs: totals.serverHandlerSumMs,
    serverDbMs: totals.serverDbSumMs,
    clientPhases: phaseSplit.client,
    serverPhases: phaseSplit.server,
    serverApiCalls: collectServerApiCalls(snapshot),
    databaseQueries: collectDatabaseQueries(snapshot),
    isComplete: totals.isComplete,
    headline: resolveHeadline(totals.wallClockMs, totals.isComplete),
  };
};

const formatCoreMetricDuration = formatProfileDurationMs;