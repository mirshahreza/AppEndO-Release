import { toId, fromId, toIsoString } from './workflowDbValues';
import { createRow, deleteRows } from '../../db/controlPlaneTableModel';
import { getWorkItemAttachmentModel } from './workflowSequelizeModels';

/** HWF-1.7 — bytes stored in-DB (per user decision 2026-08-30: deliberately not the disk-based `file-manager` pattern). Caps enforced here in the service layer, not the schema, so limits can be tuned without a migration. */
export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ATTACHMENTS_PER_WORK_ITEM = 10;

type WorkItemAttachmentMeta = {
  id: number;
  workItemId: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByUserId: number;
  createdAt: string;
};

type WorkItemAttachmentWithData = WorkItemAttachmentMeta & { data: Buffer };

const mapMetaRow = (row: { id: string; workItemId: string; filename: string; mimeType: string; sizeBytes: number; uploadedByUserId: string; createdAt: Date }): WorkItemAttachmentMeta => ({
  id: fromId(row.id),
  workItemId: fromId(row.workItemId),
  filename: row.filename,
  mimeType: row.mimeType,
  sizeBytes: row.sizeBytes,
  uploadedByUserId: fromId(row.uploadedByUserId),
  createdAt: toIsoString(row.createdAt)!,
});

export class AttachmentTooLargeError extends Error {}
export class TooManyAttachmentsError extends Error {}

export async function createWorkItemAttachment(input: { workItemId: number; filename: string; mimeType: string; data: Buffer; uploadedByUserId: number }): Promise<WorkItemAttachmentMeta> {
  if (input.data.byteLength > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new AttachmentTooLargeError(`Attachment exceeds the ${MAX_ATTACHMENT_SIZE_BYTES} byte limit.`);
  }
  const existingCount = await getWorkItemAttachmentModel().count({ where: { workItemId: toId(input.workItemId) } });
  if (existingCount >= MAX_ATTACHMENTS_PER_WORK_ITEM) {
    throw new TooManyAttachmentsError(`Work Item already has the maximum of ${MAX_ATTACHMENTS_PER_WORK_ITEM} attachments.`);
  }
  const row = await createRow(getWorkItemAttachmentModel(), {
    workItemId: toId(input.workItemId),
    filename: input.filename,
    mimeType: input.mimeType,
    sizeBytes: input.data.byteLength,
    data: input.data,
    uploadedByUserId: toId(input.uploadedByUserId),
  });
  return mapMetaRow(row);
}

export async function listWorkItemAttachments(workItemId: number): Promise<WorkItemAttachmentMeta[]> {
  const rows = await getWorkItemAttachmentModel().findAll({
    where: { workItemId: toId(workItemId) },
    attributes: ['id', 'workItemId', 'filename', 'mimeType', 'sizeBytes', 'uploadedByUserId', 'createdAt'],
    order: [['createdAt', 'ASC']],
    raw: true,
  });
  return rows.map(mapMetaRow);
}

export async function getWorkItemAttachmentWithData(id: number): Promise<WorkItemAttachmentWithData | null> {
  const row = await getWorkItemAttachmentModel().findOne({ where: { id: toId(id) }, raw: true });
  if (!row) return null;
  return { ...mapMetaRow(row), data: Buffer.from(row.data) };
}

export async function deleteWorkItemAttachment(id: number, workItemId: number): Promise<boolean> {
  const result = await deleteRows(getWorkItemAttachmentModel(), { id: toId(id), workItemId: toId(workItemId) });
  return result.count > 0;
}
