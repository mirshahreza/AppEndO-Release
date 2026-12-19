import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of workbooks.routes.ts: my personal spreadsheets.
 * Editing cells (`sheets`) is the grid's job, so chat lists, reads, creates, renames, shares and
 * deletes. The public `/:id/open` pair (link sharing, rate-limited) is marked in nonOperationRoutes.ts.
 *
 * Sharing stores each person by an access key (their email, or their id when they have none). Chat
 * names people by username, so `core.workbooks.share` resolves each username to its key, adds or
 * removes the keys on the workbook's current list, and saves it.
 */

const workbookId = { type: 'string', description: 'Workbook id (from core.workbooks.list).', minLength: 1, maxLength: 64 } as const;
const usernames = (description: string) => ({
  type: 'array',
  description,
  items: { type: 'string' },
} as const);

type AccessControl = {
  accessMode?: string;
  allowRoles: string[];
  allowUsers: string[];
  denyRoles: string[];
  denyUsers: string[];
};
type WorkbookItem = { accessControl?: Partial<AccessControl> | null; accessPermission?: string };
type WorkbookBody = { item?: WorkbookItem };

export const WORKBOOK_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workbooks.list', {
    routes: [{ method: 'GET', path: '/api/workbooks' }],
    summary: 'Lists my workbooks (personal spreadsheets).',
    purpose: 'Find a workbook to open, rename, share or delete.',
    lookupFor: 'workbook',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workbooks.shared', {
    routes: [{ method: 'GET', path: '/api/workbooks/shared' }],
    summary: 'Lists the workbooks other people shared with me.',
    purpose: 'Answer "which spreadsheets were shared with me".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workbooks.get', {
    routes: [{ method: 'GET', path: '/api/workbooks/:id' }],
    summary: 'Reads one workbook: its sheets, cells and who it is shared with.',
    purpose: 'Look at the data in a workbook.',
    input: { type: 'object', properties: { id: workbookId }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workbooks.create', {
    routes: [{ method: 'POST', path: '/api/workbooks' }],
    summary: 'Creates an empty workbook that only I can see.',
    purpose: 'Start a new spreadsheet.',
    input: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the workbook.', minLength: 1, maxLength: 200 },
        note: { type: 'string', description: 'Note.', maxLength: 2000 },
      },
      required: ['name'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.workbooks.rename', {
    routes: [{ method: 'PATCH', path: '/api/workbooks/:id' }],
    summary: 'Renames my workbook or changes its note (owner only).',
    purpose: 'Give a workbook a better name.',
    input: {
      type: 'object',
      properties: {
        id: workbookId,
        name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 200 },
        note: { type: 'string', description: 'New note.', maxLength: 2000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.workbooks.share', {
    routes: [
      { method: 'GET', path: '/api/workbooks/:id' },
      { method: 'GET', path: '/api/workbooks/resolve-username' },
      { method: 'PATCH', path: '/api/workbooks/:id/access' },
    ],
    summary: 'Shares my workbook with people, or stops sharing it with them (owner only).',
    purpose: 'Let colleagues see or edit a spreadsheet.',
    input: {
      type: 'object',
      properties: {
        id: workbookId,
        addUsernames: usernames('People to share with.'),
        removeUsernames: usernames('People to stop sharing with.'),
        permission: { type: 'string', description: 'What the people may do: view (default) or edit. Applies to everyone it is shared with.', enum: ['view', 'edit'] },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    run: async (args, { dispatch }) => {
      const path = `/api/workbooks/${encodeURIComponent(String(args.id))}`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const item: WorkbookItem = (current.body as WorkbookBody | null)?.item ?? {};
      const acl: Partial<AccessControl> = item.accessControl ?? {};

      const keyOf = async (username: string): Promise<string | null> => {
        const found = await dispatch({ method: 'GET', path: '/api/workbooks/resolve-username', query: { username } });
        const body = found.body as { exists?: boolean; accessKey?: string } | null;
        return found.statusCode < 300 && body?.exists && body.accessKey ? body.accessKey : null;
      };
      const unknown: string[] = [];
      const resolveAll = async (names: unknown): Promise<string[]> => {
        const keys: string[] = [];
        for (const name of Array.isArray(names) ? names.map(String) : []) {
          const key = await keyOf(name);
          if (key) keys.push(key); else unknown.push(name);
        }
        return keys;
      };
      const added = await resolveAll(args.addUsernames);
      const removed = new Set(await resolveAll(args.removeUsernames));
      if (unknown.length > 0) return { statusCode: 404, body: { error: `Unknown usernames: ${unknown.join(', ')}.` } };

      const allowUsers = [...new Set([...(acl.allowUsers ?? []), ...added])].filter((key) => !removed.has(key));
      return dispatch({
        method: 'PATCH',
        path: `${path}/access`,
        body: {
          accessControl: {
            accessMode: acl.accessMode ?? 'specific',
            allowRoles: acl.allowRoles ?? [],
            allowUsers,
            denyRoles: acl.denyRoles ?? [],
            denyUsers: acl.denyUsers ?? [],
          },
          permission: args.permission ?? item.accessPermission ?? 'view',
        },
      });
    },
  }),
  coreOperation('core.workbooks.delete', {
    routes: [{ method: 'DELETE', path: '/api/workbooks/:id' }],
    summary: 'Deletes my workbook (owner only).',
    purpose: 'Remove a spreadsheet I no longer need.',
    input: { type: 'object', properties: { id: workbookId }, required: ['id'], additionalProperties: false },
    risk: 'write',
    tags: ['destructive'],
  }),
];
