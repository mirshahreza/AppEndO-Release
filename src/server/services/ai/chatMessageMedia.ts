import type { ChatMessageMedia } from '../../../core/ai/IAiProvider';
import type { AgentMessageAttachment } from '../../../shared/api/contracts/ai/agentMessageAttachments';
import { findStoredFileForUser, readStoredFileBytes } from '../files/fileStore.service';

/**
 * #31 — the model boundary for a message's files. A message holds File Store references; here they
 * become what the model can take: images and PDFs as media parts (vision models), text files as
 * text, and a short note for anything the model cannot take, so it knows the file is there.
 */

/** Bytes sent to the model for one request, newest messages first; older files become notes. */
const MAX_MEDIA_BYTES_PER_REQUEST = 30 * 1024 * 1024;
const MAX_TEXT_FILE_CHARS = 60_000;

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv', 'application/json']);

export type ResolvedMessageFiles = {
  /** Text to append to the message: text files' contents and notes for files the model cannot take. */
  text: string;
  media: ChatMessageMedia[];
};

const formatSize = (bytes: number): string => (
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
);

const note = (attachment: AgentMessageAttachment, reason: string): string => (
  `[Attached ${attachment.kind}: ${attachment.name} (${attachment.mimeType}, ${formatSize(attachment.size)}). ${reason}]`
);

type Budget = { remaining: number };

const resolveOne = async (
  attachment: AgentMessageAttachment,
  userId: number,
  vision: boolean,
  budget: Budget,
): Promise<{ text?: string; media?: ChatMessageMedia }> => {
  if (attachment.kind === 'audio') {
    return { text: note(attachment, 'This model cannot listen to audio, so its content is not available here.') };
  }
  const isText = TEXT_MIME_TYPES.has(attachment.mimeType);
  if (!isText && !vision) {
    return { text: note(attachment, 'The selected model cannot read images or documents, so its content is not available here.') };
  }
  const record = await findStoredFileForUser(attachment.fileId, userId);
  if (!record) return { text: note(attachment, 'The file is no longer available.') };
  if (record.sizeBytes > budget.remaining) {
    return { text: note(attachment, 'Left out: this request already carries as many files as it can.') };
  }
  const bytes = await readStoredFileBytes(record).catch(() => null);
  if (!bytes) return { text: note(attachment, 'The file is no longer available.') };
  budget.remaining -= bytes.byteLength;
  if (isText) {
    const content = bytes.toString('utf8');
    const clipped = content.length > MAX_TEXT_FILE_CHARS;
    return {
      text: [
        `[Attached file: ${record.name}${clipped ? ` (first ${MAX_TEXT_FILE_CHARS} characters)` : ''}]`,
        '```',
        clipped ? content.slice(0, MAX_TEXT_FILE_CHARS) : content,
        '```',
      ].join('\n'),
    };
  }
  return {
    media: {
      kind: attachment.kind === 'image' ? 'image' : 'file',
      mediaType: record.mimeType,
      name: record.name,
      data: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    },
  };
};

/**
 * Resolves every message's files for one request. Only the owner's files are read. The newest
 * messages get the byte budget first, so the turn being answered keeps its files.
 */
export const resolveMessagesFiles = async <T extends { attachments?: AgentMessageAttachment[] }>(
  messages: readonly T[],
  userId: number,
  options: { vision: boolean },
): Promise<Array<ResolvedMessageFiles | null>> => {
  const budget: Budget = { remaining: MAX_MEDIA_BYTES_PER_REQUEST };
  const resolved: Array<ResolvedMessageFiles | null> = messages.map(() => null);
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const attachments = messages[index]!.attachments ?? [];
    if (!attachments.length) continue;
    const texts: string[] = [];
    const media: ChatMessageMedia[] = [];
    for (const attachment of attachments) {
      // eslint-disable-next-line no-await-in-loop
      const part = await resolveOne(attachment, userId, options.vision, budget);
      if (part.text) texts.push(part.text);
      if (part.media) media.push(part.media);
    }
    resolved[index] = { text: texts.join('\n\n'), media };
  }
  return resolved;
};

/** The message text the model sees: what the user wrote, then the files' text and notes. */
export const withFilesText = (content: string, files: ResolvedMessageFiles | null): string => (
  files?.text ? [content.trim(), files.text].filter(Boolean).join('\n\n') : content
);
