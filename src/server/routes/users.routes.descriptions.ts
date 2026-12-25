import { randomBytes } from 'node:crypto';
import type { DispatchResponse, OperationDefinition, OperationRunContext } from '../services/api-catalog/operationRegistry';
import { coreOperation as describe, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 — description contract of the users, roles and attributes routes (users.routes.ts).
 * Users, roles and attributes are `sensitive`: every change shows an approval card.
 *
 * There is no free-form profile edit: PUT /api/users/:id and /:id/profile replace the whole
 * profile, so a partial call from chat would clear the fields it does not send (both are
 * `chat-excluded` in nonOperationRoutes.ts).
 */

const userId = { type: 'integer', description: 'Numeric id of the user (from core.users.list).', minimum: 1 } as const;

const PERSON_TYPE_CODES = { individual: '100.2.1', company: '100.2.2' } as const;

/** Throwaway password: the account is reset right after create, so nobody ever knows it. */
const generateThrowawayPassword = (): string => `${randomBytes(24).toString('base64url')}Aa1!`;

const roleId = { type: 'integer', description: 'Numeric id of the role (from core.roles.list).', minimum: 1 } as const;

export const attributeFields = {
  attributeKey: { type: 'string', description: 'Key of the attribute (from the matching attributes read operation).', maxLength: 200 },
  value: {
    type: 'array',
    description: 'New value. One item for a single-value attribute, several for a list attribute. Numbers, dates and true/false as text.',
    items: { type: 'string' },
  },
  clear: { type: 'boolean', description: 'true to remove the value instead of setting one.' },
} as const;

type AttributeItem = { settingsAttribute: { id: number; key: string; cardinality?: string | null }; value: unknown };

/**
 * Sets one attribute by its key: reads the attributes first to find its id and whether it holds a
 * list, then sends only that value. Other attributes are not touched.
 */
export const setOneAttribute = (pathOf: (args: Record<string, unknown>) => string) => async (
  args: Record<string, unknown>,
  { dispatch }: OperationRunContext,
): Promise<DispatchResponse> => {
  const path = pathOf(args);
  const current = await dispatch({ method: 'GET', path });
  if (current.statusCode >= 300) return current;
  const items = ((current.body as { items?: AttributeItem[] } | null)?.items ?? []);
  const wanted = String(args.attributeKey ?? '').trim().toLowerCase();
  const match = items.find((item) => String(item.settingsAttribute?.key ?? '').toLowerCase() === wanted);
  if (!match) {
    return { statusCode: 404, body: { error: `No attribute with key "${String(args.attributeKey)}".`, keys: items.map((item) => item.settingsAttribute?.key) } };
  }
  const values = Array.isArray(args.value) ? args.value.map(String) : [];
  const isList = String(match.settingsAttribute.cardinality ?? '').toLowerCase() === 'multi';
  const value = args.clear === true ? null : isList ? values : (values[0] ?? null);
  return dispatch({ method: 'PUT', path, body: { values: [{ settingsAttributeId: match.settingsAttribute.id, value }] } });
};

export const USERS_OPERATIONS: OperationDefinition[] = [
  describe('core.users.list', {
    routes: [{ method: 'GET', path: '/api/users' }],
    summary: 'Lists user accounts, optionally filtered by text or active state.',
    purpose: 'Find a user by username, email or name before changing it, or answer questions about users. For active users, send locked: false.',
    lookupFor: 'user',
    input: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Text matched against username, email and name.', maxLength: 200 },
        locked: { type: 'boolean', description: 'false: only active users (an active user is an account that is not locked); true: only locked accounts; leave out for all accounts.' },
        page: { type: 'integer', description: 'Page number, from 1.', minimum: 1 },
        pageSize: { type: 'integer', description: 'Rows per page (default 50).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Users: id, username, email, roles, locked.' }, { name: 'totalCount', description: 'Number of users that match, on all pages: the answer to how many users.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.users.create', {
    routes: [{ method: 'POST', path: '/api/users' }, { method: 'POST', path: '/api/users/:id/reset-password' }],
    summary: 'Creates a user account and emails the user a one-time password to set their own.',
    purpose: 'Add a new person or company account. No password is chosen in chat: the user gets a reset email and must change it at first sign-in.',
    input: {
      type: 'object',
      properties: {
        username: { type: 'string', description: 'Login name, lowercase.', minLength: 2, maxLength: 100 },
        email: { type: 'string', description: 'Email address; needed for the password email.', format: 'email' },
        personType: { type: 'string', description: 'individual or company.', enum: ['individual', 'company'] },
        firstName: { type: 'string', description: 'First name (individual).', maxLength: 100 },
        lastName: { type: 'string', description: 'Last name (individual).', maxLength: 100 },
        companyName: { type: 'string', description: 'Company name (company).', maxLength: 200 },
        roles: { type: 'array', description: 'Role names to assign (from core.roles.list).', items: { type: 'string' } },
      },
      required: ['username', 'email', 'personType'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'id', description: 'New user id.' }] },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const { personType, ...rest } = args as Record<string, unknown> & { personType: keyof typeof PERSON_TYPE_CODES };
      const created = await dispatch({
        method: 'POST',
        path: '/api/users',
        body: { ...rest, personTypeCode: PERSON_TYPE_CODES[personType], password: generateThrowawayPassword() },
      });
      const id = (created.body as { id?: unknown } | null)?.id;
      if (created.statusCode >= 300 || id === undefined || id === null) return created;
      const reset = await dispatch({ method: 'POST', path: `/api/users/${encodeURIComponent(String(id))}/reset-password` });
      if (reset.statusCode >= 300) return reset;
      return { statusCode: created.statusCode, body: { success: true, id, passwordEmail: 'queued' } };
    },
  }),
  describe('core.users.setRoles', {
    routes: [{ method: 'PUT', path: '/api/users/:id/roles' }],
    summary: 'Replaces the roles of a user.',
    purpose: 'Give or take away roles. Send the full list the user should have after the change. Refused for the assistant: needs a recent sign-in.',
    input: {
      type: 'object',
      properties: {
        id: userId,
        roles: { type: 'array', description: 'Every role name the user should have (from core.roles.list).', items: { type: 'string' } },
      },
      required: ['id', 'roles'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.users.lock', {
    routes: [{ method: 'PATCH', path: '/api/users/:id/lock' }],
    summary: 'Locks a user account so it cannot sign in.',
    purpose: 'Block an account without deleting it. Refused for the assistant: needs a recent sign-in.',
    input: { type: 'object', properties: { id: userId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.users.unlock', {
    routes: [{ method: 'PATCH', path: '/api/users/:id/unlock' }],
    summary: 'Unlocks a locked user account.',
    purpose: 'Let a locked account sign in again. Refused for the assistant: needs a recent sign-in.',
    input: { type: 'object', properties: { id: userId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.users.resetPassword', {
    routes: [{ method: 'POST', path: '/api/users/:id/reset-password' }],
    summary: 'Resets a user password: signs the user out everywhere and emails a one-time password.',
    purpose: 'Help a user who forgot their password. The new password is never shown in chat.',
    input: { type: 'object', properties: { id: userId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
  }),
  describe('core.users.delete', {
    routes: [{ method: 'DELETE', path: '/api/users/:id' }],
    summary: 'Deletes a user account.',
    purpose: 'Remove an account for good. Prefer core.users.lock when the account may be needed again.',
    input: { type: 'object', properties: { id: userId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  describe('core.roles.list', {
    routes: [{ method: 'GET', path: '/api/roles' }],
    summary: 'Lists the roles that can be assigned to users.',
    purpose: 'Find the exact role names and ids before creating a user or changing roles.',
    lookupFor: 'role',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Roles: id, name, note.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.roles.create', {
    routes: [{ method: 'POST', path: '/api/roles' }],
    summary: 'Creates a role.',
    purpose: 'Add a new role that can then be given to users. The name is stored in capitals.',
    input: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Role name, for example EDITORS. Stored in capitals.', minLength: 2, maxLength: 100 },
        note: { type: 'string', description: 'What the role is for.', maxLength: 1000 },
      },
      required: ['name'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'id', description: 'New role id.' }] },
    risk: 'sensitive',
  }),
  describe('core.roles.update', {
    routes: [{ method: 'PUT', path: '/api/roles/:id' }],
    summary: 'Renames a role or changes its note.',
    purpose: 'Rename a role or describe it. A field left out keeps its current value. Users who have the role keep it under the new name.',
    input: {
      type: 'object',
      properties: {
        id: roleId,
        name: { type: 'string', description: 'New role name.', minLength: 2, maxLength: 100 },
        note: { type: 'string', description: 'New note.', maxLength: 1000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.roles.delete', {
    routes: [{ method: 'DELETE', path: '/api/roles/:id' }],
    summary: 'Deletes a role.',
    purpose: 'Remove a role that is no longer used.',
    input: { type: 'object', properties: { id: roleId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  describe('core.roles.getAttributes', {
    routes: [{ method: 'GET', path: '/api/roles/:id/attributes' }],
    summary: 'Reads the attributes of a role and their current values.',
    purpose: 'See which attributes a role has (keys, labels, types) before changing one.',
    lookupFor: 'role attribute',
    input: { type: 'object', properties: { id: roleId }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Attributes: settingsAttribute (id, key, label, data type, list or single), value.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.roles.setAttribute', {
    routes: [{ method: 'GET', path: '/api/roles/:id/attributes' }, { method: 'PUT', path: '/api/roles/:id/attributes' }],
    summary: 'Sets or clears one attribute of a role, by its key.',
    purpose: 'Change one role attribute without touching the others.',
    input: {
      type: 'object',
      properties: { id: roleId, ...attributeFields },
      required: ['id', 'attributeKey'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: setOneAttribute((args) => `/api/roles/${encodeURIComponent(String(args.id))}/attributes`),
  }),
  describe('core.users.getAttributes', {
    routes: [{ method: 'GET', path: '/api/users/:id/attributes' }],
    summary: 'Reads the attributes of a user and their current values.',
    purpose: 'See which attributes a user has (keys, labels, types) before changing one.',
    lookupFor: 'user attribute',
    input: { type: 'object', properties: { id: userId }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Attributes: settingsAttribute (id, key, label, data type, list or single), value.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.users.setAttribute', {
    routes: [{ method: 'GET', path: '/api/users/:id/attributes' }, { method: 'PUT', path: '/api/users/:id/attributes' }],
    summary: 'Sets or clears one attribute of a user, by its key.',
    purpose: 'Change one user attribute without touching the others. System-managed attributes are refused.',
    input: {
      type: 'object',
      properties: { id: userId, ...attributeFields },
      required: ['id', 'attributeKey'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: setOneAttribute((args) => `/api/users/${encodeURIComponent(String(args.id))}/attributes`),
  }),
];
