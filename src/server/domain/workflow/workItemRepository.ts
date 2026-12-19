import { toId, fromId, toIsoString, toNullableId } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import { nextWorkItemStatus, type WorkItemCommand, type WorkItemStatus } from './transitions';
import type { WorkItemRecord } from './types';
import { createWorkItemInputSchema } from './schemas';
import type { z } from 'zod';
import { literal, Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { createRow, incrementColumn, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkItemModel, type WorkItemAttributes } from './workflowSequelizeModels';

type CreateWorkItemInput = z.infer<typeof createWorkItemInputSchema>;

const mapWorkItemRecord = (row: {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  workItemType: string;
  status: string;
  assignmentStrategy: string | null;
  assignmentEvidenceJson: string | null;
  claimedByUserId: string | null;
  priority: number;
  allowedOutcomesJson: string;
  inputJson: string;
  outputSchemaJson: string | null;
  outputJson: string | null;
  outcome: string | null;
  titleText: string;
  summaryText: string | null;
  dueAt: Date | null;
  followUpAt: Date | null;
  approvalGroupKey: string | null;
  claimedAt: Date | null;
  completedAt: Date | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}): WorkItemRecord => ({
  id: fromId(row.id),
  workflowInstanceId: fromId(row.workflowInstanceId),
  nodeInstanceId: fromId(row.nodeInstanceId),
  workItemType: row.workItemType,
  status: row.status as WorkItemStatus,
  assignmentStrategy: row.assignmentStrategy,
  assignmentEvidenceJson: row.assignmentEvidenceJson,
  claimedByUserId: toNullableId(row.claimedByUserId),
  priority: row.priority,
  allowedOutcomesJson: row.allowedOutcomesJson,
  inputJson: row.inputJson,
  outputSchemaJson: row.outputSchemaJson,
  outputJson: row.outputJson,
  outcome: row.outcome,
  titleText: row.titleText,
  summaryText: row.summaryText,
  dueAt: toIsoString(row.dueAt),
  followUpAt: toIsoString(row.followUpAt),
  approvalGroupKey: row.approvalGroupKey,
  claimedAt: toIsoString(row.claimedAt),
  completedAt: toIsoString(row.completedAt),
  stateVersion: row.stateVersion,
  createdAt: toIsoString(row.createdAt),
  updatedAt: toIsoString(row.updatedAt),
});

/** One Work Item per WORK_ITEM node occurrence (V1) — enforced by the unique `nodeInstanceId` column. */
export async function createWorkItem(input: CreateWorkItemInput): Promise<WorkItemRecord> {
  const parsed = createWorkItemInputSchema.parse(input);
  const row = await createRow(getWorkItemModel(), {
    workflowInstanceId: toId(parsed.workflowInstanceId),
    nodeInstanceId: toId(parsed.nodeInstanceId),
    workItemType: parsed.workItemType,
    status: 'OPEN',
    assignmentStrategy: parsed.assignmentStrategy ?? null,
    assignmentEvidenceJson: parsed.assignmentEvidenceJson ?? null,
    priority: parsed.priority,
    allowedOutcomesJson: parsed.allowedOutcomesJson,
    inputJson: parsed.inputJson,
    outputSchemaJson: parsed.outputSchemaJson ?? null,
    titleText: parsed.titleText,
    summaryText: parsed.summaryText ?? null,
  });
  return mapWorkItemRecord(row);
}

export async function getWorkItemById(id: number): Promise<WorkItemRecord | undefined> {
  const row = await getWorkItemModel().findOne({ where: { id: toId(id) }, raw: true });
  return row ? mapWorkItemRecord(row) : undefined;
}

export async function getWorkItemByNodeInstance(nodeInstanceId: number): Promise<WorkItemRecord | undefined> {
  const row = await getWorkItemModel().findOne({ where: { nodeInstanceId: toId(nodeInstanceId) }, raw: true });
  return row ? mapWorkItemRecord(row) : undefined;
}

/** HWF-3.2 — every Work Item ever created on one instance (any status), so "was this user ever a participant" can be decided without a dedicated participation table. */
export async function listWorkItemsByInstance(workflowInstanceId: number): Promise<WorkItemRecord[]> {
  const rows = await getWorkItemModel().findAll({ where: { workflowInstanceId: toId(workflowInstanceId) }, raw: true });
  return rows.map(mapWorkItemRecord);
}

/** Escalation Scanner source query (doc 07 section 5) — every `OPEN`/`CLAIMED` Work Item across every instance, global like the Due Timer Scanner and Recovery Scanner. */
export async function listActiveWorkItems(): Promise<WorkItemRecord[]> {
  const rows = await getWorkItemModel().findAll({ where: { status: { [Op.in]: ['OPEN', 'CLAIMED'] } }, raw: true });
  return rows.map(mapWorkItemRecord);
}

/**
 * HWF-4.5 — SLA Violations dashboard source query. Two disjoint shapes count as a violation:
 * currently overdue-and-still-open (unbounded — an item that's been open a year is still relevant),
 * or completed after its own `dueAt` (bounded to `recentCompletedWindowMs`, default 30 days, so this
 * doesn't grow into an unbounded full-table scan over every Work Item ever completed). The two
 * `dueAt < now()`/`completedAt > dueAt` comparisons stay in application code rather than the `WHERE`
 * clause — same "broad read, filter in memory" trade-off `workItemInboxService.ts`'s module doc
 * already documents for portable Postgres/MSSQL/MySQL/SQLite support (a same-row two-column compare
 * isn't expressible portably as a single indexable predicate either).
 */
export async function listCandidateSlaWorkItems(recentCompletedWindowMs = 30 * 24 * 60 * 60 * 1000): Promise<WorkItemRecord[]> {
  const cutoff = new Date(Date.now() - recentCompletedWindowMs);
  const rows = await getWorkItemModel().findAll({
    where: {
      dueAt: { [Op.ne]: null },
      [Op.or]: [{ status: { [Op.in]: ['OPEN', 'CLAIMED'] } }, { completedAt: { [Op.gte]: cutoff } }],
    },
    order: [['dueAt', 'ASC']],
    raw: true,
  });
  return rows.map(mapWorkItemRecord);
}

/** WFV2-21 — how many Work Items have ever been created for a given definition node (round-robin counter). */
export async function countWorkItemsForDefinitionNode(workflowDefinitionId: number, semanticNodeKey: string): Promise<number> {
  const sequelize = getControlPlaneSequelize();
  return getWorkItemModel().count({
    where: {
      nodeInstanceId: {
        [Op.in]: literal(
          `(SELECT n.id FROM base_workflow_node_instances n
            JOIN base_workflow_instances i ON i.id = n.workflow_instance_id
            JOIN base_workflow_revisions r ON r.id = i.workflow_revision_id
            WHERE n.semantic_node_key = ${sequelize.escape(semanticNodeKey)}
              AND r.workflow_definition_id = ${sequelize.escape(toId(workflowDefinitionId))})`,
        ),
      },
    },
  });
}

/** Inbox projection — omit input/output JSON blobs (doc 07 §10 bounded projection). */
const INBOX_LIST_ATTRIBUTES = [
  'id',
  'workflowInstanceId',
  'nodeInstanceId',
  'workItemType',
  'status',
  'assignmentStrategy',
  'assignmentEvidenceJson',
  'claimedByUserId',
  'priority',
  'allowedOutcomesJson',
  'outcome',
  'titleText',
  'summaryText',
  'dueAt',
  'followUpAt',
  'approvalGroupKey',
  'claimedAt',
  'completedAt',
  'stateVersion',
  'createdAt',
  'updatedAt',
] as const satisfies ReadonlyArray<keyof WorkItemAttributes>;

/**
 * Work Item Inbox bucket source queries (doc 07 section 10). `assignmentEvidenceJson` is stored as
 * portable `TEXT`, not a native/indexable JSON column, so assignee/role bucket membership is
 * filtered in application code after a status-scoped read — see `workItemInboxService.ts`'s module
 * doc comment. Default ordering is applied here (`priority DESC, createdAt ASC, id ASC`).
 *
 * Optional `completedAtGte` bounds COMPLETED/CANCELLED scans (MINE_RECENT) so the query does not
 * grow into a full historical table read.
 */
export async function listWorkItemsByStatuses(
  statuses: readonly WorkItemStatus[],
  options?: { completedAtGte?: Date; take?: number },
): Promise<WorkItemRecord[]> {
  const rows = await getWorkItemModel().findAll({
    where: {
      status: { [Op.in]: [...statuses] },
      ...(options?.completedAtGte
        ? { completedAt: { [Op.gte]: options.completedAtGte } }
        : {}),
    },
    attributes: [...INBOX_LIST_ATTRIBUTES],
    order: [['priority', 'DESC'], ['createdAt', 'ASC'], ['id', 'ASC']],
    ...(options?.take != null ? { limit: options.take } : {}),
    raw: true,
  });
  return rows.map((row) =>
    mapWorkItemRecord({
      ...row,
      inputJson: '{}',
      outputSchemaJson: null,
      outputJson: null,
    }),
  );
}

/** CAS status transition — guard from transitions.ts. Claim additionally requires OPEN + expected version (eligible expected-version claim, doc 03 section 15). */
export async function transitionWorkItemStatus(
  id: number,
  expectedStateVersion: number,
  command: WorkItemCommand,
  patch: { claimedByUserId?: number | null; outcome?: string; outputJson?: string } = {},
): Promise<WorkItemRecord> {
  const existing = await getWorkItemById(id);
  if (!existing) {
    throw new WorkflowDomainError('WF_EXEC_WORK_ITEM_NOT_ACTIVE', 'WorkItem not found.', { id });
  }
  const nextStatus = nextWorkItemStatus(existing.status, command);
  if (!nextStatus) {
    throw new WorkflowDomainError('WF_EXEC_WORK_ITEM_NOT_ACTIVE', `Illegal Work Item command ${command} from ${existing.status}.`, { id, command });
  }
  const result = await updateRows(
    getWorkItemModel(),
    {
      status: nextStatus,
      stateVersion: incrementColumn('state_version'),
      claimedAt: command === 'CLAIM' ? new Date() : undefined,
      completedAt:
        nextStatus === 'COMPLETED' || nextStatus === 'CANCELLED' || nextStatus === 'FAILED'
          ? new Date()
          : undefined,
      ...(patch.claimedByUserId !== undefined
        ? { claimedByUserId: patch.claimedByUserId != null ? toId(patch.claimedByUserId) : null }
        : {}),
      ...(patch.outcome !== undefined ? { outcome: patch.outcome } : {}),
      ...(patch.outputJson !== undefined ? { outputJson: patch.outputJson } : {}),
    },
    { id: toId(id), stateVersion: expectedStateVersion },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_WORK_ITEM_NOT_ACTIVE', 'WorkItem stateVersion is stale.', { id, expectedStateVersion });
  }
  return (await getWorkItemById(id))!;
}
