import { useMemo } from 'react';
import type { DbEnrichmentMetrics, DbEnrichmentReadiness, DbEnrichmentRun } from '../../../shared/api/contracts/db-enrichment';
import { useDbEnrichmentMetricsQuery } from '../../../shared/api/queries/dbEnrichment';

/**
 * #112 — the card and modal numbers of one data source. Everything comes from the server's
 * metrics (stored knowledge only); nothing is recomputed from runs or questions on the client.
 */
type DataSourceEnrichmentStats = {
  readiness: DbEnrichmentReadiness;
  enrichedAt: string | null;
  itemsDescribed: number;
  itemsTotal: number;
  coverage: number;
  confidence: number | null;
  verified: number;
  openQuestionCount: number;
  columnsResolved: number;
  columnsAmbiguous: number;
  latestRun: DbEnrichmentRun | undefined;
  isReady: boolean;
};

export function deriveDataSourceEnrichmentStats(metrics: DbEnrichmentMetrics | undefined): DataSourceEnrichmentStats {
  const lastRun = metrics?.lastRun ?? undefined;
  return {
    readiness: metrics?.readiness ?? 'empty',
    enrichedAt: metrics?.enrichedAt ?? null,
    itemsDescribed: metrics?.itemsDescribed ?? 0,
    itemsTotal: metrics?.itemsTotal ?? 0,
    coverage: metrics?.coverage ?? 0,
    confidence: metrics?.confidence ?? null,
    verified: metrics?.verified ?? 0,
    openQuestionCount: metrics?.openQuestionCount ?? 0,
    columnsResolved: lastRun?.columnsResolved ?? 0,
    columnsAmbiguous: lastRun?.columnsAmbiguous ?? 0,
    latestRun: lastRun,
    isReady: Boolean(metrics),
  };
}

export function useDataSourceEnrichmentStats(
  dataSourceId: string,
  options?: { enabled?: boolean },
): DataSourceEnrichmentStats {
  const metricsQuery = useDbEnrichmentMetricsQuery(dataSourceId, { enabled: options?.enabled ?? true });
  return useMemo(() => deriveDataSourceEnrichmentStats(metricsQuery.data), [metricsQuery.data]);
}
