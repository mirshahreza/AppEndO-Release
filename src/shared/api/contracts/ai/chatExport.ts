/**
 * #31 decision 27 — a user's own chats as a file (`GET /api/ai/chats/export`,
 * `GET /api/ai/chats/:id/export`). JSON by default; `?format=md` gives readable Markdown.
 */

export const CHAT_EXPORT_FORMATS = ['json', 'md'] as const;
export type ChatExportFormat = (typeof CHAT_EXPORT_FORMATS)[number];

export const parseChatExportFormat = (raw: unknown): ChatExportFormat | null => {
  if (raw === undefined || raw === null || raw === '') return 'json';
  const value = String(raw).trim().toLowerCase();
  if (value === 'markdown') return 'md';
  return (CHAT_EXPORT_FORMATS as readonly string[]).includes(value) ? value as ChatExportFormat : null;
};

export type AiChatExportToolCall = {
  name: string;
  at: string | null;
  /** null when the trace did not record an outcome. */
  ok: boolean | null;
  /** Short result or error, at most 500 characters, as stored. */
  result: string | null;
};

export type AiChatExportMessage = {
  role: 'user' | 'assistant' | 'system';
  text: string;
  attachments?: Array<{ name: string; mimeType: string }>;
};

export type AiChatExportSession = {
  id: number;
  title: string;
  modelId: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  messages: AiChatExportMessage[];
  toolCalls: AiChatExportToolCall[];
};

export type AiChatExport = {
  format: 'appendo-chat-export';
  version: 1;
  exportedAt: string;
  sessions: AiChatExportSession[];
};

/** Delete-all answer: how many chats went, and how many stay because a run in them is active. */
export type AiChatDeleteAllResponse = {
  success: true;
  deletedCount: number;
  skippedActiveCount: number;
};
