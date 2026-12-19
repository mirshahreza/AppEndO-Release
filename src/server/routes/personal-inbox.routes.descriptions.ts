import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the personal inbox routes (personal-inbox.routes.ts).
 * The personal inbox gathers everything addressed to me: work items, feedback, alerts, sent
 * messages and direct messages. Every route acts only on my own items; changes are `write`.
 * Permanent delete is `chat-excluded`; "move to deleted" is the undoable form.
 */

const itemKey = {
  type: 'string',
  description: 'Inbox item key: the id of a row from core.inbox.list, such as work_item:42.',
  minLength: 3,
  maxLength: 120,
} as const;

const folderId = { type: 'integer', description: 'My folder id (from core.inbox.folders).', minimum: 1 } as const;

const SYSTEM_FOLDER_REFS = { inbox: [], archived: ['system:archived'], deleted: ['system:deleted'] } as const;

export const PERSONAL_INBOX_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.inbox.list', {
    routes: [{ method: 'GET', path: '/api/personal-inbox' }],
    summary: 'Lists my inbox: work items, feedback, alerts and messages addressed to me, newest first.',
    purpose: 'Answer "what is in my inbox", "do I have new messages", and find an item to reply to.',
    lookupFor: 'inbox item',
    input: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          description: 'Only one kind of item.',
          enum: ['all', 'work_item', 'feedback', 'alert', 'message_dispatch', 'direct_message'],
        },
        folder: { type: 'string', description: 'inbox (default), archived, deleted, all, or u:<folderId> for one of my folders.', maxLength: 40 },
        take: { type: 'integer', description: 'Most rows.', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Items: id (the item key), kind, title, summary, surfacedAt, attention (action_required, unread or none).' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.summary', {
    routes: [{ method: 'GET', path: '/api/personal-inbox/summary' }],
    summary: 'Counts my inbox items by kind and how many need attention.',
    purpose: 'Answer "how many unread items do I have".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.read', {
    routes: [{ method: 'GET', path: '/api/personal-inbox/items/detail' }],
    summary: 'Reads one inbox item in full: sender, text, attachments, replies.',
    purpose: 'Open an item before replying or forwarding.',
    input: { type: 'object', properties: { itemKey }, required: ['itemKey'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.reply', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/items/reply' }],
    summary: 'Replies to the sender of an inbox item.',
    purpose: 'Answer a message or an alert from the inbox.',
    input: {
      type: 'object',
      properties: { itemKey, body: { type: 'string', description: 'Reply text.', minLength: 1, maxLength: 8000 } },
      required: ['itemKey', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.inbox.forward', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/items/forward' }],
    summary: 'Forwards an inbox item to another user, with an optional note.',
    purpose: 'Send an item on to a colleague.',
    input: {
      type: 'object',
      properties: {
        itemKey,
        recipientUserId: { type: 'integer', description: 'Who gets it (from core.users.list or core.messages.recipients).', minimum: 1 },
        note: { type: 'string', description: 'Note to add.', maxLength: 4000 },
      },
      required: ['itemKey', 'recipientUserId'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.inbox.markUnread', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/mark-unread' }],
    summary: 'Marks an inbox item as unread again.',
    purpose: 'Keep an item flagged to come back to it.',
    input: { type: 'object', properties: { itemKey }, required: ['itemKey'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.markDone', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/dismiss-attention' }],
    summary: 'Clears the "needs attention" mark of an inbox item (marks it as seen).',
    purpose: 'Mark an item as read.',
    input: { type: 'object', properties: { itemKey }, required: ['itemKey'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.moveToFolder', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/items/folders' }],
    summary: 'Moves an inbox item to the inbox, archive, deleted, or one of my folders.',
    purpose: 'Archive, delete (undoable) or file an item.',
    input: {
      type: 'object',
      properties: {
        itemKey,
        folder: { type: 'string', description: 'inbox, archived or deleted. Leave out when using folderId.', enum: ['inbox', 'archived', 'deleted'] },
        folderId: { ...folderId, description: 'One of my folders (from core.inbox.folders). Leave out when using folder.' },
      },
      required: ['itemKey'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      if ((args.folder === undefined) === (args.folderId === undefined)) {
        return { statusCode: 400, body: { error: 'Give exactly one of folder or folderId.' } };
      }
      const folderRefs = args.folderId !== undefined
        ? [`user:${Number(args.folderId)}`]
        : [...SYSTEM_FOLDER_REFS[args.folder as keyof typeof SYSTEM_FOLDER_REFS]];
      return dispatch({ method: 'POST', path: '/api/personal-inbox/items/folders', body: { itemKey: args.itemKey, folderRefs } });
    },
  }),
  coreOperation('core.inbox.folders', {
    routes: [{ method: 'GET', path: '/api/personal-inbox/folders' }],
    summary: 'Lists my inbox folders.',
    purpose: 'Find a folder id to file an item or rename the folder.',
    lookupFor: 'inbox folder',
    input: NO_INPUT,
    output: { fields: [{ name: 'userFolders', description: 'Folders: id, name.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.createFolder', {
    routes: [{ method: 'POST', path: '/api/personal-inbox/folders' }],
    summary: 'Creates an inbox folder.',
    purpose: 'Add a folder to file items in.',
    input: { type: 'object', properties: { name: { type: 'string', description: 'Folder name.', minLength: 1, maxLength: 100 } }, required: ['name'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.inbox.renameFolder', {
    routes: [{ method: 'PATCH', path: '/api/personal-inbox/folders/:folderId' }],
    summary: 'Renames one of my inbox folders.',
    purpose: 'Rename a folder.',
    input: {
      type: 'object',
      properties: { folderId, name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 100 } },
      required: ['folderId', 'name'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.inbox.deleteFolder', {
    routes: [{ method: 'DELETE', path: '/api/personal-inbox/folders/:folderId' }],
    summary: 'Deletes one of my inbox folders.',
    purpose: 'Remove a folder.',
    input: { type: 'object', properties: { folderId }, required: ['folderId'], additionalProperties: false },
    risk: 'write',
    tags: ['destructive'],
  }),
];
