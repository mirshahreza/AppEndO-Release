import { toId, fromId, toIsoString } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import { nextWorkflowBranchTokenStatus, type WorkflowBranchTokenCommand, type WorkflowBranchTokenStatus } from './transitions';
import type { WorkflowBranchTokenRecord } from './types';
import { Op } from 'sequelize';
import { createRows, incrementColumn, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkflowBranchTokenModel } from './workflowSequelizeModels';

const mapWorkflowBranchTokenRecord = (row: {
  id: string;
  workflowInstanceId: string;
  splitNodeKey: string;
  joinNodeKey: string;
  branchEdgeKey: string;
  status: string;
  stateVersion: number;
  createdAt: Date | null;
  terminalAt: Date | null;
}): WorkflowBranchTokenRecord => ({
  id: fromId(row.id),
  workflowInstanceId: fromId(row.workflowInstanceId),
  splitNodeKey: row.splitNodeKey,
  joinNodeKey: row.joinNodeKey,
  branchEdgeKey: row.branchEdgeKey,
  status: row.status as WorkflowBranchTokenStatus,
  stateVersion: row.stateVersion,
  createdAt: toIsoString(row.createdAt),
  terminalAt: toIsoString(row.terminalAt),
});

type BranchTokenSeed = { splitNodeKey: string; joinNodeKey: string; branchEdgeKey: string };

/** Unique `(workflowInstanceId, splitNodeKey, branchEdgeKey)` — a branch edge is tokenized at most once per split, per instance. */
export async function createBranchTokensForSplit(
  workflowInstanceId: number,
  tokens: readonly BranchTokenSeed[],
): Promise<WorkflowBranchTokenRecord[]> {
  await createRows(getWorkflowBranchTokenModel(), tokens.map((token) => ({
      workflowInstanceId: toId(workflowInstanceId),
      splitNodeKey: token.splitNodeKey,
      joinNodeKey: token.joinNodeKey,
      branchEdgeKey: token.branchEdgeKey,
      status: 'ACTIVE' as const,
    })));
  const rows = await getWorkflowBranchTokenModel().findAll({
    where: {
      workflowInstanceId: toId(workflowInstanceId),
      splitNodeKey: { [Op.in]: tokens.map((t) => t.splitNodeKey) },
    },
    raw: true,
  });
  return rows.map(mapWorkflowBranchTokenRecord);
}

export async function getBranchTokenById(id: number): Promise<WorkflowBranchTokenRecord | undefined> {
  const row = await getWorkflowBranchTokenModel().findOne({ where: { id: toId(id) }, raw: true });
  return row ? mapWorkflowBranchTokenRecord(row) : undefined;
}

/** CAS terminal transition — guard from transitions.ts. */
async function transitionBranchTokenStatus(
  id: number,
  expectedStateVersion: number,
  command: WorkflowBranchTokenCommand,
): Promise<WorkflowBranchTokenRecord> {
  const existing = await getBranchTokenById(id);
  if (!existing) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowBranchToken not found.', { id });
  }
  const nextStatus = nextWorkflowBranchTokenStatus(existing.status, command);
  if (!nextStatus) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', `Illegal branch-token command ${command} from ${existing.status}.`, { id, command });
  }
  const result = await updateRows(
    getWorkflowBranchTokenModel(),
    { status: nextStatus, terminalAt: new Date(), stateVersion: incrementColumn('state_version') },
    { id: toId(id), stateVersion: expectedStateVersion, status: 'ACTIVE' },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowBranchToken stateVersion is stale or already terminal.', { id, expectedStateVersion });
  }
  return (await getBranchTokenById(id))!;
}
