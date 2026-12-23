/**
 * #31 — files a chat message can carry. The bytes are in the File Store; a message holds only the
 * reference (`fileId`). One list for the upload route, the panel's file picker and the model boundary.
 */
import { EXCEL_MIME_TYPE, WORD_MIME_TYPE } from '../documents/types';

export type ChatFileKind = 'image' | 'audio' | 'file';

const MB = 1024 * 1024;

export const CHAT_FILE_TYPES: Readonly<Record<string, { kind: ChatFileKind; maxBytes: number }>> = {
  'image/png': { kind: 'image', maxBytes: 10 * MB },
  'image/jpeg': { kind: 'image', maxBytes: 10 * MB },
  'image/webp': { kind: 'image', maxBytes: 10 * MB },
  'image/gif': { kind: 'image', maxBytes: 10 * MB },
  'audio/mpeg': { kind: 'audio', maxBytes: 25 * MB },
  'audio/mp4': { kind: 'audio', maxBytes: 25 * MB },
  'audio/wav': { kind: 'audio', maxBytes: 25 * MB },
  'audio/webm': { kind: 'audio', maxBytes: 25 * MB },
  'audio/ogg': { kind: 'audio', maxBytes: 25 * MB },
  'application/pdf': { kind: 'file', maxBytes: 20 * MB },
  [WORD_MIME_TYPE]: { kind: 'file', maxBytes: 10 * MB },
  [EXCEL_MIME_TYPE]: { kind: 'file', maxBytes: 10 * MB },
  'text/plain': { kind: 'file', maxBytes: 2 * MB },
  'text/markdown': { kind: 'file', maxBytes: 2 * MB },
  'text/csv': { kind: 'file', maxBytes: 2 * MB },
  'application/json': { kind: 'file', maxBytes: 2 * MB },
};

export const CHAT_FILE_MAX_BYTES = 25 * MB;

/** Browsers often send no type (or a generic one) for these; the extension decides. */
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  txt: 'text/plain',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  pdf: 'application/pdf',
  docx: WORD_MIME_TYPE,
  xlsx: EXCEL_MIME_TYPE,
};

/** The accepted MIME type for an upload, or null when the file type is not allowed. */
export const resolveChatFileMimeType = (fileName: string, declaredMimeType: string): string | null => {
  const declared = declaredMimeType.split(';')[0]!.trim().toLowerCase();
  if (CHAT_FILE_TYPES[declared]) return declared;
  if (declared === 'audio/x-wav' || declared === 'audio/wave') return 'audio/wav';
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  const byExtension = MIME_BY_EXTENSION[extension];
  return byExtension && (!declared || declared === 'application/octet-stream' || declared.startsWith('text/')) ? byExtension : null;
};

/** The file picker's `accept` value. */
export const CHAT_FILE_ACCEPT = [
  ...Object.keys(CHAT_FILE_TYPES),
  ...Object.keys(MIME_BY_EXTENSION).map((extension) => `.${extension}`),
].join(',');

export const chatFileUrl = (fileId: string): string => `/api/ai/files/${encodeURIComponent(fileId)}`;
