import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #31 decision 22 — description contract of my-memory.routes.ts: the current user's own
 * assistant memory (every user, the caller's memory only). In a chat run the assistant already has
 * this user's memories in its prompt and changes them with `remember_for_me` / `forget_for_me`;
 * these operations serve My assistant memory and callers outside a run.
 */

const text = {
  type: 'string',
  description: 'One short fact or preference to remember, in the user\'s words (no passwords, keys or personal numbers).',
  minLength: 1,
  maxLength: 500,
} as const;
const id = { type: 'integer', description: 'Id of the memory, as listed.', minimum: 1 } as const;

export const MY_MEMORY_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.myMemory.list', {
    routes: [{ method: 'GET', path: '/api/ai/my-memory' }],
    summary: 'Lists what the assistant remembers about the current user: the facts and preferences they asked it to keep.',
    purpose: 'Answer "what do you remember about me?" or review the user\'s own assistant memory. Only the caller\'s own memories are returned.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'The user\'s memories, most recent first: id, text, source (assistant when saved from chat, user when added by hand), createdAt, updatedAt.' },
        { name: 'totalCount', description: 'How many memories the user keeps.' },
        { name: 'limit', description: 'The most memories one user can keep.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myMemory.add', {
    routes: [{ method: 'POST', path: '/api/ai/my-memory' }],
    summary: 'Adds one fact or preference to the current user\'s own assistant memory.',
    purpose: 'Use when the user asks the assistant to remember something about them or how to work for them. Secrets and personal numbers (passwords, keys, national id, phone, card or account numbers, email) are refused. The same text again only moves it to the top.',
    input: { type: 'object', properties: { text }, required: ['text'], additionalProperties: false },
    output: {
      fields: [
        { name: 'item', description: 'The saved memory: id, text, source, createdAt, updatedAt.' },
        { name: 'created', description: 'false when the same memory was already kept.' },
      ],
    },
    risk: 'write',
  }),
  coreOperation('core.myMemory.delete', {
    routes: [{ method: 'DELETE', path: '/api/ai/my-memory/:id' }],
    summary: 'Deletes one item of the current user\'s own assistant memory.',
    purpose: 'Use when the user asks the assistant to forget one thing it remembers about them. Only the caller\'s own memories can be deleted.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.myMemory.clear', {
    routes: [{ method: 'DELETE', path: '/api/ai/my-memory' }],
    summary: 'Deletes all of the current user\'s own assistant memory at once.',
    purpose: 'Use when the user asks the assistant to forget all it remembers about them, not one item. It cannot be undone.',
    input: NO_INPUT,
    output: { fields: [{ name: 'deletedCount', description: 'How many memories were deleted.' }] },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
