import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the direct message routes (direct-messages.routes.ts).
 * Direct messages are one-to-one conversations between users. My threads appear in the personal
 * inbox (core.inbox.list with kind direct_message). Sending is `write`. Files are `binary`
 * (nonOperationRoutes.ts).
 */

const threadId = { type: 'integer', description: 'Conversation id (from core.inbox.list, kind direct_message, or core.messages.start).', minimum: 1 } as const;

export const DIRECT_MESSAGE_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.messages.recipients', {
    routes: [{ method: 'GET', path: '/api/direct-messages/recipients' }],
    summary: 'Finds people I can send a direct message to, by name or username.',
    purpose: 'Get the user id of the person to message.',
    lookupFor: 'message recipient',
    input: { type: 'object', properties: { search: { type: 'string', description: 'Part of the name or username.', maxLength: 200 } }, additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messages.start', {
    routes: [{ method: 'POST', path: '/api/direct-messages/threads' }],
    summary: 'Sends a direct message to a user, starting a conversation.',
    purpose: 'Message someone: "send Sara a message that the report is ready".',
    input: {
      type: 'object',
      properties: {
        recipientUserId: { type: 'integer', description: 'Who gets it (from core.messages.recipients).', minimum: 1 },
        body: { type: 'string', description: 'Message text.', minLength: 1, maxLength: 8000 },
      },
      required: ['recipientUserId', 'body'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'thread', description: 'The conversation, with its id.' }] },
    risk: 'write',
  }),
  coreOperation('core.messages.thread', {
    routes: [{ method: 'GET', path: '/api/direct-messages/threads/:threadId' }],
    summary: 'Reads a conversation: who is in it and when it last changed.',
    purpose: 'Check a conversation before replying.',
    input: { type: 'object', properties: { threadId }, required: ['threadId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messages.list', {
    routes: [{ method: 'GET', path: '/api/direct-messages/threads/:threadId/messages' }],
    summary: 'Lists the messages of a conversation.',
    purpose: 'Read what was said.',
    input: { type: 'object', properties: { threadId }, required: ['threadId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messages.send', {
    routes: [{ method: 'POST', path: '/api/direct-messages/threads/:threadId/messages' }],
    summary: 'Sends a message in an existing conversation.',
    purpose: 'Reply in a conversation.',
    input: {
      type: 'object',
      properties: { threadId, body: { type: 'string', description: 'Message text.', minLength: 1, maxLength: 8000 } },
      required: ['threadId', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.messages.markRead', {
    routes: [{ method: 'POST', path: '/api/direct-messages/threads/:threadId/read' }],
    summary: 'Marks a conversation as read.',
    purpose: 'Clear the unread mark of a conversation.',
    input: { type: 'object', properties: { threadId }, required: ['threadId'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
];
