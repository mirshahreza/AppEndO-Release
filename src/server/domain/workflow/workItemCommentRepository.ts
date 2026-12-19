import { toId, fromId, toIsoString } from './workflowDbValues';
import { createRow } from '../../db/controlPlaneTableModel';
import { getWorkItemCommentModel } from './workflowSequelizeModels';

/** HWF-4.1 — comment thread on a Work Item. */
type WorkItemCommentRecord = {
  id: number;
  workItemId: number;
  authorUserId: number;
  text: string;
  mentionedUserIds: number[];
  createdAt: string;
};

const mapRow = (row: { id: string; workItemId: string; authorUserId: string; text: string; mentionedUserIdsJson: string | null; createdAt: Date }): WorkItemCommentRecord => ({
  id: fromId(row.id),
  workItemId: fromId(row.workItemId),
  authorUserId: fromId(row.authorUserId),
  text: row.text,
  mentionedUserIds: row.mentionedUserIdsJson ? (JSON.parse(row.mentionedUserIdsJson) as number[]) : [],
  createdAt: toIsoString(row.createdAt)!,
});

export async function createWorkItemComment(input: { workItemId: number; authorUserId: number; text: string; mentionedUserIds?: number[] }): Promise<WorkItemCommentRecord> {
  const row = await createRow(getWorkItemCommentModel(), {
    workItemId: toId(input.workItemId),
    authorUserId: toId(input.authorUserId),
    text: input.text,
    mentionedUserIdsJson: input.mentionedUserIds?.length ? JSON.stringify(input.mentionedUserIds) : null,
  });
  return mapRow(row);
}

export async function listWorkItemComments(workItemId: number): Promise<WorkItemCommentRecord[]> {
  const rows = await getWorkItemCommentModel().findAll({
    where: { workItemId: toId(workItemId) },
    order: [['createdAt', 'ASC']],
    raw: true,
  });
  return rows.map(mapRow);
}

/** HWF-4.1 — "has this user posted at least one comment on this Work Item" half of the access decision (per user decision 2026-08-30: eligibility OR prior participation, so the circle never shrinks the moment someone claims). */
export async function hasUserCommentedOnWorkItem(workItemId: number, userId: number): Promise<boolean> {
  const existing = await getWorkItemCommentModel().findOne({
    where: { workItemId: toId(workItemId), authorUserId: toId(userId) },
    attributes: ['id'],
    raw: true,
  });
  return existing !== null;
}
