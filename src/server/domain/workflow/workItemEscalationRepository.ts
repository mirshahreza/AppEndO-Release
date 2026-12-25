import { toId, fromId, toIsoString } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import { nextWorkItemStatus, type WorkItemCommand, type WorkItemStatus } from './transitions';
import type { WorkItemEscalationRecord, WorkItemEscalationStatus } from './types';
import { fn, literal, Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { createRow, findRowOrThrow, incrementColumn, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkItemEscalationModel, getWorkItemModel } from './workflowSequelizeModels';

const mapWorkItemEscalationRecord = (row: {
  id: string;
  workItemId: string;
  policyStepKey: string;
  executionNumber: number;
  status: string;
  actionType: string;
  actorType: string;
  startedAt: Date | null;
  completedAt: Date | null;
  errorCode: string | null;
  evidenceJson: string | null;
  createdAt: Date | null;
}): WorkItemEscalationRecord => ({
  id: fromId(row.id),
  workItemId: fromId(row.workItemId),
  policyStepKey: row.policyStepKey,
  executionNumber: row.executionNumber,
  status: row.status as WorkItemEscalationStatus,
  actionType: row.actionType,
  actorType: row.actorType as 'SYSTEM_ESCALATION',
  startedAt: toIsoString(row.startedAt),
  completedAt: toIsoString(row.completedAt),
  errorCode: row.errorCode,
  evidenceJson: row.evidenceJson,
  createdAt: toIsoString(row.createdAt),
});

type CreateEscalationExecutionInput = {
  workItemId: number;
  expectedWorkItemStateVersion: number;
  policyStepKey: string;
  executionNumber: number;
  actionType: string;
  workItemCommand: WorkItemCommand;
  evidenceJson?: string;
};

/**
 * Atomic co-write: creates one WorkItemEscalation execution row (unique
 * `(workItemId, policyStepKey, executionNumber)` replay fence, doc 03 section 17) and applies the
 * matching WorkItem transition in the same transaction, when the escalation and the Work Item
 * transition are one domain decision.
 */
export async function createEscalationExecutionWithWorkItemTransition(
  input: CreateEscalationExecutionInput,
): Promise<{ escalation: WorkItemEscalationRecord; workItemStateVersionAfter: number }> {
  return getControlPlaneSequelize().transaction(async (tx) => {
    const workItem = await findRowOrThrow(getWorkItemModel(), {
      where: { id: toId(input.workItemId) },
      transaction: tx,
    });
    const nextStatus = nextWorkItemStatus(workItem.status as WorkItemStatus, input.workItemCommand);
    if (!nextStatus) {
      throw new WorkflowDomainError(
        'WF_EXEC_WORK_ITEM_NOT_ACTIVE',
        `Illegal Work Item command ${input.workItemCommand} from ${workItem.status}.`,
        input,
      );
    }

    const workItemUpdate = await updateRows(
      getWorkItemModel(),
      { status: nextStatus, stateVersion: incrementColumn('state_version') },
      { id: toId(input.workItemId), stateVersion: input.expectedWorkItemStateVersion },
      tx,
    );
    if (workItemUpdate.count === 0) {
      throw new WorkflowDomainError('WF_EXEC_WORK_ITEM_NOT_ACTIVE', 'WorkItem stateVersion is stale.', input);
    }

    const escalationRow = await createRow(
      getWorkItemEscalationModel(),
      {
        workItemId: toId(input.workItemId),
        policyStepKey: input.policyStepKey,
        executionNumber: input.executionNumber,
        status: 'STARTED',
        actionType: input.actionType,
        actorType: 'SYSTEM_ESCALATION',
        evidenceJson: input.evidenceJson ?? null,
      },
      tx,
    );

    return {
      escalation: mapWorkItemEscalationRecord(escalationRow),
      workItemStateVersionAfter: input.expectedWorkItemStateVersion + 1,
    };
  });
}

async function getEscalationById(id: number): Promise<WorkItemEscalationRecord | undefined> {
  const row = await getWorkItemEscalationModel().findOne({ where: { id: toId(id) }, raw: true });
  return row ? mapWorkItemEscalationRecord(row) : undefined;
}

/** Doc 03 section 17 `maxExecutions` gating — total executions ever created for one policy step, regardless of outcome. */
/** Key of one escalation step of one Work Item in `countEscalationExecutionsOfActiveWorkItems`. */
export const escalationStepId = (workItemId: number, policyStepKey: string): string => `${workItemId}:${policyStepKey}`;

/** How often each step already ran, for every active Work Item, in one query. */
export async function countEscalationExecutionsOfActiveWorkItems(): Promise<Map<string, number>> {
  const rows = (await getWorkItemEscalationModel().findAll({
    attributes: ['workItemId', 'policyStepKey', [fn('COUNT', literal('*')), 'executions']],
    where: { workItemId: { [Op.in]: literal("(SELECT id FROM base_work_items WHERE status IN ('OPEN', 'CLAIMED'))") } },
    group: ['work_item_id', 'policy_step_key'],
    raw: true,
  })) as unknown as Array<{ workItemId: string; policyStepKey: string; executions: number }>;
  return new Map(rows.map((row) => [escalationStepId(fromId(row.workItemId), row.policyStepKey), Number(row.executions)]));
}

export async function listEscalationsForWorkItem(workItemId: number): Promise<WorkItemEscalationRecord[]> {
  const rows = await getWorkItemEscalationModel().findAll({
    where: { workItemId: toId(workItemId) },
    order: [
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
    raw: true,
  });
  return rows.map(mapWorkItemEscalationRecord);
}

/** CAS terminal update for an escalation execution's own STARTED -> SUCCEEDED|FAILED result (separate from the WorkItem transition it may have triggered). */
async function completeEscalationExecution(
  id: number,
  outcome: 'SUCCEEDED' | 'FAILED',
  errorCode?: string,
): Promise<WorkItemEscalationRecord> {
  const result = await updateRows(
    getWorkItemEscalationModel(),
    { status: outcome, completedAt: new Date(), errorCode: errorCode ?? null },
    { id: toId(id), status: 'STARTED' },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkItemEscalation is not STARTED (already terminal).', { id });
  }
  return (await getEscalationById(id))!;
}
