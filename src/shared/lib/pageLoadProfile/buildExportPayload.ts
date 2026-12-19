import { buildPageLoadProfileCoreMetrics } from './buildCoreMetrics';
import { scopeSnapshotToNavigation } from './navigationScope';
import type { PageLoadProfileSnapshot } from './types';

const PAGE_LOAD_PROFILE_EXPORT_VERSION = 2 as const;

type PageLoadProfileExportPayload = {
  exportVersion: typeof PAGE_LOAD_PROFILE_EXPORT_VERSION;
  capturedAtIso: string;
  pathname: string;
  pageKey: string | null;
  isComplete: boolean;
  clientMs: number;
  serverMs: number;
  serverApiCalls: ReturnType<typeof buildPageLoadProfileCoreMetrics>['serverApiCalls'];
  databaseQueries: ReturnType<typeof buildPageLoadProfileCoreMetrics>['databaseQueries'];
};

const buildPageLoadProfileExportPayload = (
  snapshot: PageLoadProfileSnapshot,
): PageLoadProfileExportPayload => {
  const scoped = scopeSnapshotToNavigation(snapshot);
  const metrics = buildPageLoadProfileCoreMetrics(scoped);
  return {
    exportVersion: PAGE_LOAD_PROFILE_EXPORT_VERSION,
    capturedAtIso: new Date().toISOString(),
    pathname: scoped.pathname,
    pageKey: scoped.pageKey,
    isComplete: metrics.isComplete,
    clientMs: metrics.clientMs,
    serverMs: metrics.serverMs,
    serverApiCalls: metrics.serverApiCalls,
    databaseQueries: metrics.databaseQueries,
  };
};

export const serializePageLoadProfileExport = (snapshot: PageLoadProfileSnapshot): string => (
  JSON.stringify(buildPageLoadProfileExportPayload(snapshot), null, 2)
);