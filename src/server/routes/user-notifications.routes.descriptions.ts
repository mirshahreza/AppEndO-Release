import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the notification routes (user-notifications.routes.ts).
 * Notifications are the bell alerts. My own are `read` / `write`; the admin list of everyone's
 * notifications is `read` but only admins pass its route guard. The bell badge counters are
 * plumbing (nonOperationRoutes.ts).
 */

const notificationId = { type: 'integer', description: 'Notification id (from core.notifications.list).', minimum: 1 } as const;

const eventType = { type: 'string', description: 'Kind of notification, such as workflow.escalation (from core.notifications.preferences), or * for all kinds without their own setting.', minLength: 1, maxLength: 200 } as const;

export const USER_NOTIFICATION_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.notifications.list', {
    routes: [{ method: 'GET', path: '/api/notifications' }],
    summary: 'Lists my notifications, newest first.',
    purpose: 'Answer "what notifications do I have", "anything new".',
    lookupFor: 'notification',
    input: {
      type: 'object',
      properties: {
        unreadOnly: { type: 'boolean', description: 'true for unread only.' },
        skip: { type: 'integer', description: 'Rows to skip.', minimum: 0 },
        take: { type: 'integer', description: 'Rows to return (default 20).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.unreadCount', {
    routes: [{ method: 'GET', path: '/api/notifications/unread-count' }],
    summary: 'Counts my unread notifications.',
    purpose: 'Answer "how many unread notifications do I have".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.markRead', {
    routes: [{ method: 'POST', path: '/api/notifications/:notificationId/read' }],
    summary: 'Marks one of my notifications as read.',
    purpose: 'Clear one notification.',
    input: { type: 'object', properties: { notificationId }, required: ['notificationId'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.markAllRead', {
    routes: [{ method: 'POST', path: '/api/notifications/read-all' }],
    summary: 'Marks all my notifications as read.',
    purpose: 'Clear every notification at once.',
    input: NO_INPUT,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.preferences', {
    routes: [{ method: 'GET', path: '/api/notifications/preferences' }],
    summary: 'Lists how I receive each kind of notification (in the app or by email, one by one or as a digest).',
    purpose: 'See my notification settings.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.setPreference', {
    routes: [{ method: 'PUT', path: '/api/notifications/preferences' }],
    summary: 'Sets how I receive one kind of notification.',
    purpose: 'Choose in-app or email, and whether to get a daily digest, for one kind of notification. With * and EMAIL, every notification stays in the app and is also sent by email.',
    input: {
      type: 'object',
      properties: {
        eventType,
        channel: { type: 'string', description: 'IN_APP or EMAIL.', enum: ['IN_APP', 'EMAIL'] },
        digest: { type: 'boolean', description: 'true to get them together as a digest.' },
      },
      required: ['eventType', 'channel'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.resetPreference', {
    routes: [{ method: 'DELETE', path: '/api/notifications/preferences/:eventType' }],
    summary: 'Goes back to the default for one kind of notification.',
    purpose: 'Undo a notification setting.',
    input: { type: 'object', properties: { eventType }, required: ['eventType'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.adminList', {
    routes: [{ method: 'GET', path: '/api/notifications/admin' }],
    summary: 'Lists everyone\'s notifications (admins).',
    purpose: 'Check whether a user was notified.',
    input: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Text in the title or body.', maxLength: 200 },
        userId: { type: 'integer', description: 'Only this user\'s (from core.users.list).', minimum: 1 },
        unreadOnly: { type: 'boolean', description: 'true for unread only.' },
        source: { type: 'string', description: 'Only from this source.', maxLength: 100 },
        page: { type: 'integer', description: 'Page, from 1.', minimum: 1 },
        pageSize: { type: 'integer', description: 'Rows per page (default 25).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.notifications.adminGet', {
    routes: [{ method: 'GET', path: '/api/notifications/admin/:notificationId' }],
    summary: 'Reads any notification in full (admins).',
    purpose: 'See exactly what a user was sent.',
    input: { type: 'object', properties: { notificationId }, required: ['notificationId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
