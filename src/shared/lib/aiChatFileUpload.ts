import { apiFetch } from '../api/authSession';
import type { AgentMessageAttachment } from '../api/contracts/ai/agentMessageAttachments';

/** #31 — stores one chat file in the File Store; the message then carries the returned reference. */
export async function uploadAiChatFile(file: File): Promise<AgentMessageAttachment> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiFetch('/api/ai/files', { method: 'POST', body: formData });
  const body = (await response.json().catch(() => ({}))) as { attachment?: AgentMessageAttachment; error?: string };
  if (!response.ok || !body.attachment) {
    throw new Error(body.error ?? 'Failed to upload the file.');
  }
  return body.attachment;
}
