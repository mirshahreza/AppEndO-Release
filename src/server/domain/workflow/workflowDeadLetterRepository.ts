import { toId, fromId, toIsoString, toNullableId } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import type { Tx } from './engine/txTypes';
import { createRow, incrementColumn, updateRowOrThrow, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkflowDeadLetterModel } from './workflowSequelizeModels';

/**
 * WFV2-12 — durable park for unhandled workflow failures (operator dead-letter inbox).
 * Kept separate from WorkItem so the V1 one-WorkItem-per-nodeInstance unique invariant stays intact.
 */

export type WorkflowDeadLetterStatus = 'OPEN' | 'RESOLVED' | 'DISCARDED';

export type WorkflowDeadLetterRecord = {
  id: number;
  workflowInstanceId: number;
  nodeInstanceId: number;
  attemptId: number | null;
  nodeKey: string;
  status: WorkflowDeadLetterStatus;
  errorCode: string | null;
  errorClass: string | null;
  errorMessage: string | null;
  evidenceJson: string | null;
  resolvedByUserId: number | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  stateVersion: number;
  createdAt: string | null;
  updatedAt: string | null;
};

type ParkDeadLetterInput = {
  workflowInstanceId: number;
  nodeInstanceId: number;
  attemptId?: number | null;
  nodeKey: string;
  errorCode?: string | null;
  errorClass?: string | null;
  errorMessage?: string | null;
  evidenceJson?: string | null;
};

const mapRecord = (row: {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  attemptId: string | null;
  nodeKey: string;
  status: string;
  errorCode: string | null;
  errorClass: string | null;
  errorMessage: string | null;
  evidenceJson: string | null;
  resolvedByUserId: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}): WorkflowDeadLetterRecord => ({
  id: fromId(row.id),
  workflowInstanceId: fromId(row.workflowInstanceId),
  nodeInstanceId: fromId(row.nodeInstanceId),
  attemptId: toNullableId(row.attemptId),
  nodeKey: row.nodeKey,
  status: row.status as WorkflowDeadLetterStatus,
  errorCode: row.errorCode,
  errorClass: row.errorClass,
  errorMessage: row.errorMessage,
  evidenceJson: row.evidenceJson,
  resolvedByUserId: toNullableId(row.resolvedByUserId),
  resolvedAt: toIsoString(row.resolvedAt),
  resolutionNote: row.resolutionNote,
  stateVersion: row.stateVersion,
  createdAt: toIsoString(row.createdAt),
  updatedAt: toIsoString(row.updatedAt),
});

/** Idempotent park: if a dead letter already exists for the node occurrence, adopt it (OPEN stays OPEN). */
export async function parkDeadLetterInTx(tx: Tx, input: ParkDeadLetterInput): Promise<void> {
  const existing = await getWorkflowDeadLetterModel().findOne({
    where: { nodeInstanceId: toId(input.nodeInstanceId) },
    raw: true,
    transaction: tx,
  });
  if (existing) {
    if (existing.status === 'OPEN') return;
    await updateRowOrThrow(
      getWorkflowDeadLetterModel(),
      {
        status: 'OPEN',
        attemptId: input.attemptId != null ? toId(input.attemptId) : existing.attemptId,
        errorCode: input.errorCode ?? existing.errorCode,
        errorClass: input.errorClass ?? existing.errorClass,
        errorMessage: input.errorMessage ?? existing.errorMessage,
        evidenceJson: input.evidenceJson ?? existing.evidenceJson,
        resolvedByUserId: null,
        resolvedAt: null,
        resolutionNote: null,
        stateVersion: incrementColumn('state_version'),
        updatedAt: new Date(),
      },
      { id: existing.id },
      tx,
    );
    return;
  }

  await createRow(
    getWorkflowDeadLetterModel(),
    {
      workflowInstanceId: toId(input.workflowInstanceId),
      nodeInstanceId: toId(input.nodeInstanceId),
      attemptId: input.attemptId != null ? toId(input.attemptId) : null,
      nodeKey: input.nodeKey,
      status: 'OPEN',
      errorCode: input.errorCode ?? null,
      errorClass: input.errorClass ?? null,
      errorMessage: input.errorMessage ?? null,
      evidenceJson: input.evidenceJson ?? null,
    },
    tx,
  );
}

export async function listDeadLetters(input?: {
  status?: WorkflowDeadLetterStatus;
  take?: number;
}): Promise<WorkflowDeadLetterRecord[]> {
  const take = Math.min(Math.max(input?.take ?? 100, 1), 500);
  const rows = await getWorkflowDeadLetterModel().findAll({
    where: input?.status ? { status: input.status } : undefined,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: take,
    raw: true,
  });
  return rows.map(mapRecord);
}

export async function getDeadLetterById(id: number): Promise<WorkflowDeadLetterRecord | undefined> {
  const row = await getWorkflowDeadLetterModel().findOne({ where: { id: toId(id) }, raw: true });
  return row ? mapRecord(row) : undefined;
}

export async function resolveDeadLetter(input: {
  deadLetterId: number;
  expectedStateVersion: number;
  resolution: 'RESOLVED' | 'DISCARDED';
  resolvedByUserId: number | null;
  resolutionNote?: string | null;
}): Promise<WorkflowDeadLetterRecord> {
  const updated = await updateRows(
    getWorkflowDeadLetterModel(),
    {
      status: input.resolution,
      resolvedByUserId: input.resolvedByUserId != null ? toId(input.resolvedByUserId) : null,
      resolvedAt: new Date(),
      resolutionNote: input.resolutionNote ?? null,
      stateVersion: incrementColumn('state_version'),
      updatedAt: new Date(),
    },
    { id: toId(input.deadLetterId), stateVersion: input.expectedStateVersion, status: 'OPEN' },
  );
  if (updated.count === 0) {
    throw new WorkflowDomainError(
      'WF_EXEC_STALE_STATE_VERSION',
      'Dead letter is not OPEN at the expected version.',
      { deadLetterId: input.deadLetterId, expectedStateVersion: input.expectedStateVersion },
    );
  }
  const row = await getDeadLetterById(input.deadLetterId);
  if (!row) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'Dead letter vanished after resolve.', { deadLetterId: input.deadLetterId });
  }
  return row;
}
