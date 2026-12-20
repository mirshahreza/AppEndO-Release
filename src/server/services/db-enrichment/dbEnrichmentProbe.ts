import type { DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../server-function.service';
import type { DbEnrichmentResourceTracker } from './dbEnrichmentResources';
import { assertReadOnlyProbeSql } from './dbEnrichmentSqlScan';

type Row = Record<string, unknown>;

/**
 * #112 Phase 2 — runs read-only probe queries for one run: every query is checked by the guard,
 * bounded by the configured timeout, and counted for the run's source status. Procedures and
 * functions are never executed: probes are generated SELECTs over tables and views only.
 */
export class DbEnrichmentProbeRunner {
  private ran = 0;
  private failures = 0;
  private lastError: unknown = null;

  constructor(
    private readonly edgeDbQuery: EdgeDbQueryFn,
    private readonly context: { dataSourceId: string; database?: string },
    private readonly settings: DbEnrichmentSettings['probes'],
  ) {}

  get enabled(): boolean {
    return this.settings.enabled;
  }

  /** Rows of the probe, or null when it was refused, failed or timed out. */
  async run(sql: string): Promise<Row[] | null> {
    if (!this.settings.enabled) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      assertReadOnlyProbeSql(sql);
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Probe query timed out after ${this.settings.timeoutMs} ms.`)), this.settings.timeoutMs);
      });
      const result = await Promise.race([this.edgeDbQuery(sql, [], this.context), timeout]);
      this.ran += 1;
      return (Array.isArray(result.data) ? result.data : []).filter((row): row is Row => Boolean(row) && typeof row === 'object');
    } catch (error) {
      this.failures += 1;
      this.lastError = error;
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** Writes the probe line of the run's source status. */
  report(resources: DbEnrichmentResourceTracker): void {
    if (!this.settings.enabled) {
      resources.skipped('probeQueries', 'disabled_in_settings');
    } else if (this.ran === 0 && this.failures === 0) {
      resources.skipped('probeQueries', 'none_found');
    } else if (this.ran === 0) {
      resources.failed('probeQueries', this.lastError);
    } else if (this.failures > 0) {
      const detail = this.lastError instanceof Error ? this.lastError.message.slice(0, 500) : undefined;
      resources.set('probeQueries', 'partial', { reason: 'query_failed', count: this.ran, ...(detail ? { detail } : {}) });
    } else {
      resources.used('probeQueries', this.ran);
    }
  }
}
