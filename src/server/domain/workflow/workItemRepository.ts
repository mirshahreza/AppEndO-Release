import { toId, fromId, toIsoString, toNullableId } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import { nextWorkItemStatus, type WorkItemCommand, type WorkItemStatus } from './transitions';
import type { WorkItemRecord } from './types';
import { createWorkItemInputSchema } from './schemas';
import type { z } from 'zod';
import { col, literal, Op, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { countRowsBy, createRow, incrementColumn, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkItemModel, type WorkItemAttributes } from './workflowSequelizeModels';

/**
 * The `resolved_*` columns for this assignment evidence (doc 03 section 8): the user of a USER assignment or the role of
 * a ROLE assignment. Every write of `assignmentEvidenceJson` writes them too; the Inbox filters on them.
 */
export const resolvedAssigneeOf = (evidenceJson: string | null | undefined): Pick<WorkItemAttributes, 'resolvedUserId' | 'resolvedRoleId'> => {
  let evidence: { resolvedType?: unknown; resolvedUserId?: unknown; resolvedRoleId?: unknown } | null = null;
  try {
    evidence = evidenceJson ? JSON.parse(evidenceJson) : null;
  } catch {
    // Unreadable evidence names nobody.
  }
  const userId = evidence?.resolvedType === 'USER' ? evidence.resolvedUserId : null;
  const roleId = evidence?.resolvedType === 'ROLE' ? evidence.resolvedRoleId : null;
  return {
    resolvedUserId: typeof userId === 'number' && Number.isInteger(userId) ? toId(userId) : null,
    resolvedRoleId: typeof roleId === 'string' && roleId ? roleId : null,
  };
};

const ASSIGNEE_FILL_BATCH = 500;

/** Fills the assignee columns of Work Items a version without them wrote: of every one, or only of the active ones. */
export async function fillWorkItemAssignees(options: { activeOnly?: boolean } = {}): Promise<void> {
  for (let lastId = '0'; ;) {
    const rows = await getWorkItemModel().findAll({
      attributes: ['id', 'assignmentEvidenceJson'],
      where: {
        id: { [Op.gt]: lastId },
        resolvedUserId: null,
        resolvedRoleId: null,
        assignmentEvidenceJson: { [Op.ne]: null },
        ...(options.activeOnly ? { status: { [Op.in]: ['OPEN', 'CLAIMED'] } } : {}),
      },
      order: [['id', 'ASC']],
      limit: ASSIGNEE_FILL_BATCH,
      raw: true,
    });
    for (const row of rows) {
      const assignee = resolvedAssigneeOf(row.assignmentEvidenceJson);
      if (assignee.resolvedUserId === null && assignee.resolvedRoleId === null) continue;
      // Only while nobody reassigned it in the meantime.
      await updateRows(getWorkItemModel(), assignee, { id: row.id, resolvedUserId: null, resolvedRoleId: null });
    }
    if (rows.length < ASSIGNEE_FILL_BATCH) return;
    lastId = String(rows[rows.length - 1]!.id);
  }
}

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
    ...resolvedAssigneeOf(parsed.assignmentEvidenceJson),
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

export type EscalationCandidate = {
  workItemId: number;
  nodeInstanceId: number;
  workflowInstanceId: number;
  semanticNodeKey: string;
  workflowRevisionId: number;
  createdAt: string | null;
};

const ACTIVE_WORK_ITEM_SQL = "status IN ('OPEN', 'CLAIMED')";

/** Escalation Scanner, step 1: the revisions that RUNNING instances with an active Work Item are on. */
export async function listRevisionIdsWithActiveWorkItems(): Promise<number[]> {
  const rows = await getWorkflowInstanceModel().findAll({
    attributes: ['workflowRevisionId'],
    where: {
      status: 'RUNNING',
      id: { [Op.in]: literal(`(SELECT workflow_instance_id FROM base_work_items WHERE ${ACTIVE_WORK_ITEM_SQL})`) },
    },
    group: ['workflow_revision_id'],
    raw: true,
  });
  return rows.map((row) => fromId(row.workflowRevisionId));
}

/** Escalation Scanner, step 2: the active Work Items of RUNNING instances on these revisions, without their JSON columns. */
export async function listEscalationCandidates(revisionIds: readonly number[]): Promise<EscalationCandidate[]> {
  if (revisionIds.length === 0) return [];
  const instances = await getWorkflowInstanceModel().findAll({
    attributes: ['id', 'workflowRevisionId'],
    where: {
      status: 'RUNNING',
      workflowRevisionId: { [Op.in]: revisionIds.map(toId) },
      id: { [Op.in]: literal(`(SELECT workflow_instance_id FROM base_work_items WHERE ${ACTIVE_WORK_ITEM_SQL})`) },
    },
    raw: true,
  });
  const revisionByInstance = new Map(instances.map((row) => [String(row.id), fromId(row.workflowRevisionId)]));
  const items = await getWorkItemModel().findAll({
    attributes: ['id', 'nodeInstanceId', 'workflowInstanceId', 'createdAt'],
    where: { status: { [Op.in]: ['OPEN', 'CLAIMED'] } },
    order: [['id', 'ASC']],
    raw: true,
  });
  const nodes = await getWorkflowNodeInstanceModel().findAll({
    attributes: ['id', 'semanticNodeKey'],
    where: { id: { [Op.in]: literal(`(SELECT node_instance_id FROM base_work_items WHERE ${ACTIVE_WORK_ITEM_SQL})`) } },
    raw: true,
  });
  const nodeKeyById = new Map(nodes.map((row) => [String(row.id), row.semanticNodeKey]));
  return items.flatMap((item) => {
    const workflowRevisionId = revisionByInstance.get(String(item.workflowInstanceId));
    const semanticNodeKey = nodeKeyById.get(String(item.nodeInstanceId));
    if (workflowRevisionId === undefined || semanticNodeKey === undefined) return [];
    return [{
      workItemId: fromId(item.id),
      nodeInstanceId: fromId(item.nodeInstanceId),
      workflowInstanceId: fromId(item.workflowInstanceId),
      semanticNodeKey,
      workflowRevisionId,
      createdAt: toIsoString(item.createdAt),
    }];
  });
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
  'workItemType',
  'status',
  'priority',
  'allowedOutcomesJson',
  'titleText',
  'summaryText',
  'dueAt',
  'followUpAt',
  'approvalGroupKey',
  'createdAt',
] as const satisfies ReadonlyArray<keyof WorkItemAttributes>;

export type WorkItemInboxQuery = {
  statuses: readonly WorkItemStatus[];
  /** Assigned to this user. */
  assignedToUserId?: number;
  /** Offered to one of these roles. */
  offeredToRoles?: readonly string[];
  claimedByUserId?: number;
  /** Claimed by this user or assigned to them. */
  involvedUserId?: number;
  completedSince?: Date;
  workItemType?: string;
  priorityMin?: number;
  priorityMax?: number;
  dueBefore?: Date;
};

export type WorkItemInboxRow = Pick<
  WorkItemRecord,
  'id' | 'workItemType' | 'status' | 'priority' | 'allowedOutcomesJson' | 'titleText' | 'summaryText' | 'dueAt' | 'followUpAt' | 'approvalGroupKey' | 'createdAt'
>;

const inboxWhere = (query: WorkItemInboxQuery): WhereOptions<WorkItemAttributes> => {
  const priority = {
    ...(query.priorityMin !== undefined ? { [Op.gte]: query.priorityMin } : {}),
    ...(query.priorityMax !== undefined ? { [Op.lte]: query.priorityMax } : {}),
  };
  return {
    status: { [Op.in]: [...query.statuses] },
    ...(query.assignedToUserId !== undefined ? { resolvedUserId: toId(query.assignedToUserId) } : {}),
    ...(query.offeredToRoles ? { resolvedRoleId: { [Op.in]: [...query.offeredToRoles] } } : {}),
    ...(query.claimedByUserId !== undefined ? { claimedByUserId: toId(query.claimedByUserId) } : {}),
    ...(query.involvedUserId !== undefined
      ? { [Op.or]: [{ claimedByUserId: toId(query.involvedUserId) }, { resolvedUserId: toId(query.involvedUserId) }] }
      : {}),
    ...(query.completedSince ? { completedAt: { [Op.gte]: query.completedSince } } : {}),
    ...(query.workItemType !== undefined ? { workItemType: query.workItemType } : {}),
    ...(query.priorityMin !== undefined || query.priorityMax !== undefined ? { priority } : {}),
    ...(query.dueBefore ? { dueAt: { [Op.lt]: query.dueBefore } } : {}),
  };
};

/** Work Item Inbox bucket source query (doc 07 section 10), in the default order `priority DESC, createdAt ASC, id ASC`. */
export async function listInboxWorkItems(query: WorkItemInboxQuery, page?: { offset: number; limit: number }): Promise<WorkItemInboxRow[]> {
  const rows = await getWorkItemModel().findAll({
    where: inboxWhere(query),
    attributes: [...INBOX_LIST_ATTRIBUTES],
    order: [['priority', 'DESC'], ['createdAt', 'ASC'], ['id', 'ASC']],
    ...(page ?? {}),
    raw: true,
  });
  return rows.map((row) => ({
    id: fromId(row.id),
    workItemType: row.workItemType,
    status: row.status as WorkItemStatus,
    priority: row.priority,
    allowedOutcomesJson: row.allowedOutcomesJson,
    titleText: row.titleText,
    summaryText: row.summaryText,
    dueAt: toIsoString(row.dueAt),
    followUpAt: toIsoString(row.followUpAt),
    approvalGroupKey: row.approvalGroupKey,
    createdAt: toIsoString(row.createdAt),
  }));
}

export async function countInboxWorkItems(query: WorkItemInboxQuery): Promise<number> {
  return getWorkItemModel().count({ where: inboxWhere(query) });
}

/**
 * WFV2-21 — the number of active Work Items of each of these users. An item counts once for whoever claimed it and once
 * for whoever it is assigned to.
 */
export async function countActiveWorkItemsOfUsers(userIds: readonly number[]): Promise<Map<number, number>> {
  const ids = userIds.map(toId);
  const active = { status: { [Op.in]: ['OPEN', 'CLAIMED'] } };
  const [claimed, assigned] = await Promise.all([
    countRowsBy(getWorkItemModel(), 'claimedByUserId', { ...active, claimedByUserId: { [Op.in]: ids } }),
    countRowsBy(getWorkItemModel(), 'resolvedUserId', {
      ...active,
      resolvedUserId: { [Op.in]: ids },
      [Op.or]: [{ claimedByUserId: null }, { claimedByUserId: { [Op.ne]: col('resolved_user_id') } }],
    }),
  ]);
  return new Map(userIds.map((userId) => [userId, (claimed.get(toId(userId)) ?? 0) + (assigned.get(toId(userId)) ?? 0)]));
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
