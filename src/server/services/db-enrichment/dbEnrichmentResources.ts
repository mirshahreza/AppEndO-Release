import type {
  DbEnrichmentResource,
  DbEnrichmentResourceReason,
  DbEnrichmentResourceState,
  DbEnrichmentResourceStatus,
} from '../../../shared/api/contracts/db-enrichment';

const errorDetail = (error: unknown): string => (
  (error instanceof Error ? error.message : String(error)).slice(0, 500)
);

/** Looks like the login lacks a permission (SQL Server, PostgreSQL and MySQL wording). */
const PERMISSION_ERROR = /permission|denied|not authorized|insufficient privilege|access violation/i;

/**
 * #112 — collects, per run, whether each optional source was used, skipped or failed, and why.
 * The run stores the list; the UI shows it so a skipped source is never silent.
 */
export class DbEnrichmentResourceTracker {
  private readonly statuses = new Map<DbEnrichmentResource, DbEnrichmentResourceStatus>();

  set(resource: DbEnrichmentResource, state: DbEnrichmentResourceState, extra?: {
    reason?: DbEnrichmentResourceReason;
    detail?: string;
    count?: number;
  }): void {
    this.statuses.set(resource, { resource, state, ...extra });
  }

  used(resource: DbEnrichmentResource, count?: number): void {
    this.set(resource, 'used', count === undefined ? undefined : { count });
  }

  skipped(resource: DbEnrichmentResource, reason: DbEnrichmentResourceReason, detail?: string): void {
    this.set(resource, 'skipped', { reason, ...(detail ? { detail } : {}) });
  }

  failed(resource: DbEnrichmentResource, error: unknown): void {
    const detail = errorDetail(error);
    this.set(resource, 'failed', { reason: PERMISSION_ERROR.test(detail) ? 'no_permission' : 'query_failed', detail });
  }

  get(resource: DbEnrichmentResource): DbEnrichmentResourceStatus | undefined {
    return this.statuses.get(resource);
  }

  list(): DbEnrichmentResourceStatus[] {
    return [...this.statuses.values()];
  }
}
