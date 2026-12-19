import { toId, fromId, toIsoString } from './workflowDbValues';
import { Op } from 'sequelize';
import { createRow, deleteRows } from '../../db/controlPlaneTableModel';
import { getWorkItemDelegationRuleModel } from './workflowSequelizeModels';

/**
 * HWF-2.4 — Out-of-Office self-service delegation (per user decision 2026-08-30: applies only to
 * NEW Work Item assignment resolution, no sweep of already-open items). A rule redirects a specific
 * resolved-USER assignment target to a delegate while `now()` falls in `[startAt, endAt]`.
 */
type WorkItemDelegationRuleRecord = {
  id: number;
  userId: number;
  delegateUserId: number;
  startAt: string;
  endAt: string;
  createdAt: string;
};

const mapRow = (row: { id: string; userId: string; delegateUserId: string; startAt: Date; endAt: Date; createdAt: Date }): WorkItemDelegationRuleRecord => ({
  id: fromId(row.id),
  userId: fromId(row.userId),
  delegateUserId: fromId(row.delegateUserId),
  startAt: toIsoString(row.startAt)!,
  endAt: toIsoString(row.endAt)!,
  createdAt: toIsoString(row.createdAt)!,
});

export async function createDelegationRule(input: { userId: number; delegateUserId: number; startAt: string; endAt: string }): Promise<WorkItemDelegationRuleRecord> {
  const row = await createRow(getWorkItemDelegationRuleModel(), {
    userId: toId(input.userId),
    delegateUserId: toId(input.delegateUserId),
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
  });
  return mapRow(row);
}

export async function listDelegationRulesForOwner(userId: number): Promise<WorkItemDelegationRuleRecord[]> {
  const rows = await getWorkItemDelegationRuleModel().findAll({
    where: { userId: toId(userId) },
    order: [['startAt', 'DESC']],
    raw: true,
  });
  return rows.map(mapRow);
}

/** Only the rule's own owner may delete it. Returns `false` (not an error) when the rule doesn't exist or belongs to someone else — same idempotent-by-construction convention as `markNotificationRead`. */
export async function deleteOwnDelegationRule(id: number, ownerUserId: number): Promise<boolean> {
  const result = await deleteRows(getWorkItemDelegationRuleModel(), { id: toId(id), userId: toId(ownerUserId) });
  return result.count > 0;
}

/** Called from `dispatchService.ts` right after a WORK_ITEM assignment resolves to a specific user — resolves to the delegate's id when an active rule covers `now()`, or `null` when none applies. If multiple rules overlap, the most recently created one wins (author's own responsibility not to create overlapping rules; not validated here). */
export async function resolveActiveDelegate(userId: number, atInstant: Date = new Date()): Promise<number | null> {
  const rule = await getWorkItemDelegationRuleModel().findOne({
    where: { userId: toId(userId), startAt: { [Op.lte]: atInstant }, endAt: { [Op.gte]: atInstant } },
    order: [['createdAt', 'DESC']],
    raw: true,
  });
  return rule ? fromId(rule.delegateUserId) : null;
}
