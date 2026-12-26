import { countInboxWorkItems, listInboxWorkItems, type WorkItemInboxQuery, type WorkItemInboxRow } from '../workItemRepository';
import { WorkflowDomainError } from '../errors';
import type { WorkItemStatus } from '../transitions';

/**
 * Work Item Inbox (doc 07 section 10) — the four canonical buckets, default ordering (`priority
 * DESC, createdAt ASC, id ASC`, already applied by `listInboxWorkItems`'s `orderBy`), and the
 * "claimed item disappears from AVAILABLE_TO_CLAIM" behavior (a plain consequence of querying
 * live `OPEN` status, not a second visibility flag).
 *
 * Buckets, filters and pages are decided in SQL: the assignee in `assignmentEvidenceJson` is repeated in the
 * indexed columns `resolved_user_id` / `resolved_role_id` (#326). The doc 09 section 4 authorized-scope filter (excluding
 * items outside the actor's authorized scope regardless of assignment match) is NOT implemented —
 * no authorization/scope primitive exists yet in this repository (same documented gap as every
 * operational command since Slice 5); callers must apply that filter themselves once doc09
 * infrastructure exists. `titleText`/`summaryText`/`inputJson`/`outputJson` exposure already
 * matches doc 07 section 10's bounded projection (raw `inputJson`/`outputJson` are never included).
 */

export type WorkItemInboxBucket = 'MINE_ASSIGNED' | 'MINE_CLAIMED' | 'AVAILABLE_TO_CLAIM' | 'MINE_RECENT';

type WorkItemInboxActor = { userId: number; roles: string[] };

type WorkItemInboxFilters = { workItemType?: string; priorityMin?: number; priorityMax?: number; overdueOnly?: boolean };

type WorkItemInboxItem = {
  id: number;
  workItemType: string;
  titleText: string;
  summaryText: string | null;
  priority: number;
  status: WorkItemStatus;
  createdAt: string | null;
  dueAt: string | null;
  followUpAt: string | null;
  approvalGroupKey: string | null;
  allowedOutcomes: string[];
};

const DEFAULT_RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function toInboxItem(workItem: WorkItemInboxRow): WorkItemInboxItem {
  return {
    id: workItem.id,
    workItemType: workItem.workItemType,
    titleText: workItem.titleText,
    summaryText: workItem.summaryText,
    priority: workItem.priority,
    status: workItem.status,
    createdAt: workItem.createdAt,
    dueAt: workItem.dueAt,
    followUpAt: workItem.followUpAt,
    approvalGroupKey: workItem.approvalGroupKey,
    allowedOutcomes: JSON.parse(workItem.allowedOutcomesJson) as string[],
  };
}

/** The rows of one bucket, or null when the actor cannot have any. */
function bucketQuery(bucket: WorkItemInboxBucket, actor: WorkItemInboxActor, filters: WorkItemInboxFilters = {}, recentWindowMs = DEFAULT_RECENT_WINDOW_MS): WorkItemInboxQuery | null {
  const filter = {
    workItemType: filters.workItemType,
    priorityMin: Number.isFinite(filters.priorityMin) ? filters.priorityMin : undefined,
    priorityMax: Number.isFinite(filters.priorityMax) ? filters.priorityMax : undefined,
    dueBefore: filters.overdueOnly ? new Date() : undefined,
  };
  switch (bucket) {
    case 'MINE_ASSIGNED':
      return { ...filter, statuses: ['OPEN'], assignedToUserId: actor.userId };
    case 'MINE_CLAIMED':
      return { ...filter, statuses: ['CLAIMED'], claimedByUserId: actor.userId };
    case 'AVAILABLE_TO_CLAIM':
      return actor.roles.length === 0 ? null : { ...filter, statuses: ['OPEN'], offeredToRoles: actor.roles };
    case 'MINE_RECENT':
      return { ...filter, statuses: ['COMPLETED', 'CANCELLED'], involvedUserId: actor.userId, completedSince: new Date(Date.now() - recentWindowMs) };
    default: {
      const exhaustive: never = bucket;
      throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', `Unknown Work Item Inbox bucket: ${JSON.stringify(exhaustive)}`, {});
    }
  }
}

/** The three active buckets of one actor, for the personal inbox. */
export async function listActiveWorkItemInbox(actor: WorkItemInboxActor): Promise<{ assigned: WorkItemInboxItem[]; claimed: WorkItemInboxItem[]; claimable: WorkItemInboxItem[] }> {
  const [assigned, claimed, claimable] = await Promise.all([
    listWorkItemInbox('MINE_ASSIGNED', actor),
    listWorkItemInbox('MINE_CLAIMED', actor),
    listWorkItemInbox('AVAILABLE_TO_CLAIM', actor),
  ]);
  return { assigned, claimed, claimable };
}

export async function listWorkItemInbox(
  bucket: WorkItemInboxBucket,
  actor: WorkItemInboxActor,
  filters?: WorkItemInboxFilters,
  recentWindowMs?: number,
): Promise<WorkItemInboxItem[]> {
  const query = bucketQuery(bucket, actor, filters, recentWindowMs);
  return query ? (await listInboxWorkItems(query)).map(toInboxItem) : [];
}

/** One page of a bucket, with the size of the whole bucket under the same filters. */
export async function pageWorkItemInbox(
  bucket: WorkItemInboxBucket,
  actor: WorkItemInboxActor,
  filters: WorkItemInboxFilters,
  page: { offset: number; limit: number },
): Promise<{ items: WorkItemInboxItem[]; total: number }> {
  const query = bucketQuery(bucket, actor, filters);
  if (!query) return { items: [], total: 0 };
  const [rows, total] = await Promise.all([listInboxWorkItems(query, page), countInboxWorkItems(query)]);
  return { items: rows.map(toInboxItem), total };
}
