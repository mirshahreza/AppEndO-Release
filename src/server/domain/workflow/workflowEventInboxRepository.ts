import { randomUUID } from 'node:crypto';
import { toId, fromId, toIsoString } from './workflowDbValues';
import { WorkflowDomainError } from './errors';
import { nextWorkflowEventInboxStatus, type WorkflowEventInboxCommand, type WorkflowEventInboxStatus } from './transitions';
import type { WorkflowEventInboxRecord } from './types';
import { literal, Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { createRow, incrementColumn, updateRows } from '../../db/controlPlaneTableModel';
import { getWorkflowEventInboxModel } from './workflowSequelizeModels';

/** Sentinel prefix for rows with no caller-supplied dedup key (Slice 1 plan D6) — kept out of the public record shape. */
const NO_DEDUP_SENTINEL_PREFIX = '__no_dedup__:';

const isSentinelDeduplicationKey = (key: string): boolean => key.startsWith(NO_DEDUP_SENTINEL_PREFIX);

const mapWorkflowEventInboxRecord = (row: {
  id: string;
  eventName: string;
  providerEventId: string | null;
  eventSourceIdentity: string;
  correlationEncoderVersion: string | null;
  correlationHashAlgorithm: string | null;
  correlationValueHash: string | null;
  payloadJson: string | null;
  source: string | null;
  receivedAt: Date | null;
  processedAt: Date | null;
  status: string;
  deduplicationKey: string;
  recheckUntil: Date | null;
  leaseOwnerId: string | null;
  leaseExpiresAt: Date | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}): WorkflowEventInboxRecord => ({
  id: fromId(row.id),
  eventName: row.eventName,
  providerEventId: row.providerEventId,
  eventSourceIdentity: row.eventSourceIdentity,
  correlationEncoderVersion: row.correlationEncoderVersion,
  correlationHashAlgorithm: row.correlationHashAlgorithm,
  correlationValueHash: row.correlationValueHash,
  payloadJson: row.payloadJson,
  source: row.source,
  receivedAt: toIsoString(row.receivedAt),
  processedAt: toIsoString(row.processedAt),
  status: row.status as WorkflowEventInboxStatus,
  deduplicationKey: isSentinelDeduplicationKey(row.deduplicationKey) ? null : row.deduplicationKey,
  recheckUntil: toIsoString(row.recheckUntil),
  leaseOwnerId: row.leaseOwnerId,
  leaseExpiresAt: toIsoString(row.leaseExpiresAt),
  stateVersion: row.stateVersion,
  createdAt: toIsoString(row.createdAt),
  updatedAt: toIsoString(row.updatedAt),
});

type InsertOrReturnExistingInboxInput = {
  eventName: string;
  providerEventId?: string;
  eventSourceIdentity: string;
  correlationEncoderVersion?: string;
  correlationHashAlgorithm?: string;
  correlationValueHash?: string;
  payloadJson?: string;
  source?: string;
  deduplicationKey?: string;
  recheckUntilMs?: number;
};

const DEFAULT_RECHECK_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Insert-or-return-existing dedup semantics (doc 03 section 27). A nullable caller
 * `deduplicationKey` is stored NOT NULL via a generated unique sentinel when absent (Slice 1 plan
 * D6) so `@@unique([eventSourceIdentity, deduplicationKey])` stays portable across every provider,
 * including SQL Server (which treats unique-index NULLs as equal, unlike Postgres/MySQL/SQLite).
 */
export async function insertOrReturnExistingInbox(
  input: InsertOrReturnExistingInboxInput,
): Promise<{ record: WorkflowEventInboxRecord; wasCreated: boolean }> {
  const deduplicationKey = input.deduplicationKey ?? `${NO_DEDUP_SENTINEL_PREFIX}${randomUUID()}`;
  const receivedAt = new Date();
  try {
    const row = await createRow(getWorkflowEventInboxModel(), {
      eventName: input.eventName,
      providerEventId: input.providerEventId ?? null,
      eventSourceIdentity: input.eventSourceIdentity,
      correlationEncoderVersion: input.correlationEncoderVersion ?? null,
      correlationHashAlgorithm: input.correlationHashAlgorithm ?? null,
      correlationValueHash: input.correlationValueHash ?? null,
      payloadJson: input.payloadJson ?? null,
      source: input.source ?? null,
      receivedAt,
      status: 'RECEIVED',
      deduplicationKey,
      recheckUntil: new Date(receivedAt.getTime() + (input.recheckUntilMs ?? DEFAULT_RECHECK_WINDOW_MS)),
    });
    return { record: mapWorkflowEventInboxRecord(row), wasCreated: true };
  } catch (error) {
    // Unique-constraint violation on (eventSourceIdentity, deduplicationKey) — return the existing row.
    if (input.deduplicationKey) {
      const existing = await getWorkflowEventInboxModel().findOne({
        where: { eventSourceIdentity: input.eventSourceIdentity, deduplicationKey },
        raw: true,
      });
      if (existing) {
        return { record: mapWorkflowEventInboxRecord(existing), wasCreated: false };
      }
    }
    throw error;
  }
}

export async function getInboxById(id: number): Promise<WorkflowEventInboxRecord | undefined> {
  const row = await getWorkflowEventInboxModel().findOne({ where: { id: toId(id) }, raw: true });
  return row ? mapWorkflowEventInboxRecord(row) : undefined;
}

/** Bounded-recheck sweep source query (doc 03 section 23) — every `UNMATCHED` row still within its `recheckUntil` bound and not currently claimed. Only rows with a wait they could match now: the rest would be claimed and released again on every sweep. */
export async function listRecheckEligibleUnmatchedInbox(now: Date): Promise<WorkflowEventInboxRecord[]> {
  const inboxModel = getWorkflowEventInboxModel();
  const inbox = getControlPlaneSequelize().getQueryInterface().quoteIdentifier(inboxModel.name);
  const matchableNow = `EXISTS (SELECT 1 FROM base_workflow_waits w
    INNER JOIN base_workflow_instances i ON i.id = w.workflow_instance_id
    WHERE w.status = 'ACTIVE' AND w.wait_type IN ('EVENT', 'SUBFLOW') AND i.status = 'RUNNING'
      AND w.event_name = ${inbox}.event_name AND w.correlation_value_hash = ${inbox}.correlation_value_hash)`;
  const rows = await inboxModel.findAll({
    where: {
      status: 'UNMATCHED',
      recheckUntil: { [Op.gt]: now },
      [Op.or]: [{ leaseExpiresAt: null }, { leaseExpiresAt: { [Op.lte]: now } }],
      [Op.and]: [literal(matchableNow)],
    },
    order: [
      ['receivedAt', 'ASC'],
      ['id', 'ASC'],
    ],
    raw: true,
  });
  return rows.map(mapWorkflowEventInboxRecord);
}

/**
 * Releases a correlation-attempt lease without a status transition — used when a claimed row was
 * already `UNMATCHED` (a recheck-sweep attempt that again found no match) and stays `UNMATCHED`, so
 * no row in `transitions.ts`'s `EVENT_INBOX_ROWS` applies (that table only has `UNMATCHED →
 * CORRELATED`, no `UNMATCHED → UNMATCHED`). Unlike `transitionInboxStatus`, this never changes status.
 */
export async function releaseInboxCorrelationClaim(id: number, expectedStateVersion: number): Promise<WorkflowEventInboxRecord> {
  const result = await updateRows(
    getWorkflowEventInboxModel(),
    { leaseOwnerId: null, leaseExpiresAt: null, stateVersion: incrementColumn('state_version') },
    { id: toId(id), stateVersion: expectedStateVersion },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox stateVersion is stale for claim release.', { id, expectedStateVersion });
  }
  return (await getInboxById(id))!;
}

/** Claims a RECEIVED or non-final UNMATCHED row for correlation/recheck — expected-version lease mutation, no semantic status change. */
export async function claimForCorrelation(
  id: number,
  expectedStateVersion: number,
  leaseOwnerId: string,
  leaseDurationMs: number,
): Promise<WorkflowEventInboxRecord> {
  const existing = await getInboxById(id);
  if (!existing) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox not found.', { id });
  }
  const now = new Date();
  const isClaimable =
    existing.status === 'RECEIVED' ||
    (existing.status === 'UNMATCHED' && existing.recheckUntil !== null && new Date(existing.recheckUntil) > now);
  if (!isClaimable) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox is not claimable (terminal or final-unmatched).', { id });
  }
  const result = await updateRows(
    getWorkflowEventInboxModel(),
    {
      leaseOwnerId,
      leaseExpiresAt: new Date(now.getTime() + leaseDurationMs),
      stateVersion: incrementColumn('state_version'),
    },
    {
      id: toId(id),
      stateVersion: expectedStateVersion,
      [Op.or]: [{ leaseExpiresAt: null }, { leaseExpiresAt: { [Op.lte]: now } }],
    },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox claim precondition failed (version/lease race).', { id });
  }
  return (await getInboxById(id))!;
}

/** CAS status transition — guard from transitions.ts. `null` fromStatus models ingress-time creation and is not reachable here (handled by `insertOrReturnExistingInbox`). */
export async function transitionInboxStatus(
  id: number,
  expectedStateVersion: number,
  command: Exclude<WorkflowEventInboxCommand, 'ACCEPT_INGRESS' | 'INGRESS_REJECTED'>,
): Promise<WorkflowEventInboxRecord> {
  const existing = await getInboxById(id);
  if (!existing) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox not found.', { id });
  }
  const nextStatus = nextWorkflowEventInboxStatus(existing.status, command);
  if (!nextStatus) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', `Illegal inbox command ${command} from ${existing.status}.`, { id, command });
  }
  const result = await updateRows(
    getWorkflowEventInboxModel(),
    {
      status: nextStatus,
      processedAt: new Date(),
      stateVersion: incrementColumn('state_version'),
      leaseOwnerId: null,
      leaseExpiresAt: null,
    },
    { id: toId(id), stateVersion: expectedStateVersion },
  );
  if (result.count === 0) {
    throw new WorkflowDomainError('WF_EXEC_ENGINE_INVARIANT', 'WorkflowEventInbox stateVersion is stale.', { id, expectedStateVersion });
  }
  return (await getInboxById(id))!;
}
