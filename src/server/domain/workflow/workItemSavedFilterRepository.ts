import { toId, fromId, toIsoString } from './workflowDbValues';
import { createRow, deleteRows } from '../../db/controlPlaneTableModel';
import { getWorkItemSavedFilterModel } from './workflowSequelizeModels';

/** HWF-4.3 — server-side saved Inbox filter (per user decision 2026-08-30: explicitly not localStorage-only). */
type WorkItemSavedFilterRecord = {
  id: number;
  userId: number;
  name: string;
  filterJson: string;
  createdAt: string;
};

const mapRow = (row: { id: string; userId: string; name: string; filterJson: string; createdAt: Date }): WorkItemSavedFilterRecord => ({
  id: fromId(row.id),
  userId: fromId(row.userId),
  name: row.name,
  filterJson: row.filterJson,
  createdAt: toIsoString(row.createdAt)!,
});

export async function createSavedFilter(input: { userId: number; name: string; filterJson: string }): Promise<WorkItemSavedFilterRecord> {
  const row = await createRow(getWorkItemSavedFilterModel(), {
    userId: toId(input.userId),
    name: input.name,
    filterJson: input.filterJson,
  });
  return mapRow(row);
}

export async function listSavedFiltersForOwner(userId: number): Promise<WorkItemSavedFilterRecord[]> {
  const rows = await getWorkItemSavedFilterModel().findAll({
    where: { userId: toId(userId) },
    order: [['createdAt', 'DESC']],
    raw: true,
  });
  return rows.map(mapRow);
}

/** Only the filter's own owner may delete it — same idempotent-by-construction convention as `markNotificationRead`/`deleteOwnDelegationRule`. */
export async function deleteOwnSavedFilter(id: number, ownerUserId: number): Promise<boolean> {
  const result = await deleteRows(getWorkItemSavedFilterModel(), { id: toId(id), userId: toId(ownerUserId) });
  return result.count > 0;
}
