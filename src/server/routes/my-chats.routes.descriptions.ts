import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #31 decision 27 — description contract of my-chats.routes.ts: the current user deletes and
 * exports their own assistant chats (every signed-in user, the caller's chats only). A delete
 * removes everything that holds the chat's content and cannot be undone.
 */

const id = { type: 'integer', description: 'Id of the chat, as the chat history lists it.', minimum: 1 } as const;
const format = {
  type: 'string',
  enum: ['json', 'md'],
  description: 'File format: json (machine-readable, the default) or md (readable Markdown).',
} as const;
const exportFields = [
  { name: 'format', description: 'Always "appendo-chat-export" (JSON only).' },
  { name: 'exportedAt', description: 'When the file was made.' },
  { name: 'sessions', description: 'The chats: id, title, modelId, createdAt, updatedAt, messages (role, text, attached file names) and toolCalls (name, time, ok, short result).' },
];

export const MY_CHATS_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.myChats.export', {
    routes: [{ method: 'GET', path: '/api/ai/chats/export' }],
    summary: 'Exports all of the current user\'s own assistant chats as one file (JSON, or Markdown with format=md).',
    purpose: 'Use when the user asks for a copy of their chat history ("export my chats", "download my chats"). Only the caller\'s own chats are included; nothing is masked, and what was stored redacted stays redacted.',
    input: { type: 'object', properties: { format }, additionalProperties: false },
    output: { fields: exportFields },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myChats.exportOne', {
    routes: [{ method: 'GET', path: '/api/ai/chats/:id/export' }],
    summary: 'Exports one of the current user\'s own assistant chats as a file (JSON, or Markdown with format=md).',
    purpose: 'Use when the user asks for a copy of one chat ("export this chat"). Another user\'s chat answers not found.',
    input: { type: 'object', properties: { id, format }, required: ['id'], additionalProperties: false },
    output: { fields: exportFields },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myChats.delete', {
    routes: [{ method: 'DELETE', path: '/api/ai/chats/:id' }],
    summary: 'Deletes one of the current user\'s own assistant chats for good, with its assistant runs, tool details and attached files.',
    purpose: 'Use when the user asks to delete one chat. Only the caller\'s own chats can be deleted. A chat whose assistant run has not ended is refused (409) until the run is stopped. It cannot be undone; the user\'s assistant memory stays.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.myChats.clear', {
    routes: [{ method: 'DELETE', path: '/api/ai/chats' }],
    summary: 'Deletes all of the current user\'s own assistant chats for good, with their assistant runs, tool details and attached files.',
    purpose: 'Use when the user asks to delete all their chats or clear their chat history. Chats whose assistant run has not ended stay. It cannot be undone; the user\'s assistant memory stays.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'deletedCount', description: 'How many chats were deleted.' },
        { name: 'skippedActiveCount', description: 'How many chats stayed because an assistant run in them has not ended.' },
      ],
    },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
