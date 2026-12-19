import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of user-message-dispatches.routes.ts,
 * admin-user-message-dispatches.routes.ts, retention.routes.ts (dry run and destinations; running
 * retention deletes or archives history and is `chat-excluded`).
 */

const dispatchFilters = {
  channel: { type: 'string', description: 'Only this channel, such as EMAIL or IN_APP.', maxLength: 40 },
  deliveryStatus: { type: 'string', description: 'Only this delivery state, such as SENT or FAILED.', maxLength: 40 },
  eventType: { type: 'string', description: 'Only this kind of message.', maxLength: 120 },
} as const;

export const ADMIN_TOOL_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.messageDispatches.mine', {
    routes: [{ method: 'GET', path: '/api/user-message-dispatches' }],
    summary: 'Lists the messages the platform sent me (email and in-app), with their delivery state.',
    purpose: 'Answer "did I get the password email".',
    input: {
      type: 'object',
      properties: {
        ...dispatchFilters,
        skip: { type: 'integer', description: 'Rows to skip.', minimum: 0 },
        take: { type: 'integer', description: 'Rows to return (default 20).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messageDispatches.get', {
    routes: [{ method: 'GET', path: '/api/user-message-dispatches/:dispatchId' }],
    summary: 'Reads one message the platform sent me.',
    purpose: 'See what exactly was sent.',
    input: { type: 'object', properties: { dispatchId: { type: 'integer', description: 'Message id (from core.messageDispatches.mine).', minimum: 1 } }, required: ['dispatchId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messageDispatches.send', {
    routes: [{ method: 'POST', path: '/api/user-message-dispatches/send' }],
    summary: 'Sends a one-way in-app notification to a user (admins).',
    purpose: 'Tell a specific user something through MSGI instead of starting a chat thread.',
    input: {
      type: 'object',
      properties: {
        userId: { type: 'integer', description: 'Recipient user id (from core.users.list).', minimum: 1 },
        title: { type: 'string', description: 'Notification title.', minLength: 1, maxLength: 200 },
        body: { type: 'string', description: 'Notification body.', minLength: 1, maxLength: 4000 },
        href: { type: 'string', description: 'Optional deep link.', maxLength: 500 },
        channels: {
          type: 'array',
          description: 'Delivery channels: one or both of IN_APP and EMAIL (default IN_APP only). EMAIL skips digest and user preference.',
          items: { type: 'string' },
        },
      },
      required: ['userId', 'title', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.messageDispatches.all', {
    routes: [{ method: 'GET', path: '/api/admin/user-message-dispatches' }],
    summary: 'Lists the messages the platform sent to anyone, with their delivery state (admins).',
    purpose: 'Answer "was the email to Ali delivered", "which emails failed today".',
    input: {
      type: 'object',
      properties: {
        ...dispatchFilters,
        userId: { type: 'integer', description: 'Only messages to this user (from core.users.list).', minimum: 1 },
        createdFrom: { type: 'string', description: 'From this time, ISO.', maxLength: 40 },
        createdTo: { type: 'string', description: 'Until this time, ISO.', maxLength: 40 },
        page: { type: 'integer', description: 'Page number, from 0.', minimum: 0 },
        pageSize: { type: 'integer', description: 'Rows per page (default 25).', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.retention.destinations', {
    routes: [{ method: 'GET', path: '/api/retention/destinations' }],
    summary: 'Lists where old logs and history are archived before removal (admins).',
    purpose: 'Answer "where do old logs go".',
    input: { type: 'object', properties: {}, additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.retention.dryRun', {
    routes: [{ method: 'POST', path: '/api/retention/dry-run' }],
    summary: 'Counts what the retention rules would archive or remove now, without changing anything (admins).',
    purpose: 'Answer "how much old log data would be cleaned up".',
    input: {
      type: 'object',
      properties: { scope: { type: 'string', description: 'logs, recordEvents, or all.', enum: ['logs', 'recordEvents', 'all'] } },
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
];
