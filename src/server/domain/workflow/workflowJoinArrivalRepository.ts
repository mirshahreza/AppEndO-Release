import { toId, fromId, toIsoString } from './workflowDbValues';
import type { WorkflowJoinArrivalRecord } from './types';
import { createRow } from '../../db/controlPlaneTableModel';
import { getWorkflowJoinArrivalModel } from './workflowSequelizeModels';

const mapWorkflowJoinArrivalRecord = (row: {
  id: string;
  workflowInstanceId: string;
  joinNodeInstanceId: string;
  branchTokenId: string;
  arrivedAt: Date | null;
}): WorkflowJoinArrivalRecord => ({
  id: fromId(row.id),
  workflowInstanceId: fromId(row.workflowInstanceId),
  joinNodeInstanceId: fromId(row.joinNodeInstanceId),
  branchTokenId: fromId(row.branchTokenId),
  arrivedAt: toIsoString(row.arrivedAt),
});

/**
 * Unique `(joinNodeInstanceId, branchTokenId)` proves exactly-once arrival per required token
 * (doc 03 section 24) — a concurrent duplicate insert for the same pair fails on the DB
 * constraint; callers should treat that failure as "already arrived", not retry as a new arrival.
 */
export async function recordJoinArrival(input: {
  workflowInstanceId: number;
  joinNodeInstanceId: number;
  branchTokenId: number;
}): Promise<WorkflowJoinArrivalRecord> {
  const row = await createRow(getWorkflowJoinArrivalModel(), {
    workflowInstanceId: toId(input.workflowInstanceId),
    joinNodeInstanceId: toId(input.joinNodeInstanceId),
    branchTokenId: toId(input.branchTokenId),
  });
  return mapWorkflowJoinArrivalRecord(row);
}

export async function listJoinArrivalsForNode(joinNodeInstanceId: number): Promise<WorkflowJoinArrivalRecord[]> {
  const rows = await getWorkflowJoinArrivalModel().findAll({
    where: { joinNodeInstanceId: toId(joinNodeInstanceId) },
    order: [['arrivedAt', 'ASC']],
    raw: true,
  });
  return rows.map(mapWorkflowJoinArrivalRecord);
}
