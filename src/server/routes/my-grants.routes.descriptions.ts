import { DELEGATED_GRANT_DEFAULT_DAYS, DELEGATED_GRANT_MAX_DAYS } from '../../shared/api/contracts/ai/delegatedGrant';
import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/** #243 — description contract of my-grants.routes.ts. Starting a task has no operation: only a person does it, on the card. */

const id = { type: 'string', description: 'Id of the permission, as listed.' } as const;
const GRANT_FIELDS = 'id, title, subjectKind (what it is for), operations (operationId, risk, and preApproval with the fixed values and free text fields when a write may run without asking), maxRisk, status (active, expired or revoked), expiresAt, lastUsedAt, createdAt';

export const MY_GRANTS_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.myGrants.list', {
    routes: [{ method: 'GET', path: '/api/ai/my-grants' }],
    summary: 'Lists the permissions the current user gave the assistant to work for them in the background.',
    purpose: 'Answer "what may you do without me?", "which background jobs did I allow?" or "when does that permission end?". Only the caller\'s own permissions are returned.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: `The user's permissions, newest first: ${GRANT_FIELDS}.` }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myGrants.requests', {
    routes: [{ method: 'GET', path: '/api/ai/my-grants/requests' }],
    summary: 'Lists the workflows that ask the current user to let the assistant act in their name.',
    purpose: 'Answer "who wants my consent?" or "why is my workflow waiting for me?". It only shows them: the user allows or refuses in the Left to the assistant window.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Requests, newest first: id, workflowName, title, instructions, operations (operationId, risk, preApproval), days the consent would last, createdAt.' }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myGrants.get', {
    routes: [{ method: 'GET', path: '/api/ai/my-grants/:id' }],
    summary: 'Reads one permission the current user gave the assistant for background work.',
    purpose: 'See exactly which operations and fixed values one permission covers and until when. Another user\'s permission is not found.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'item', description: `The permission: ${GRANT_FIELDS}.` }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myGrants.renew', {
    routes: [{ method: 'POST', path: '/api/ai/my-grants/:id/renew' }],
    summary: 'Continues a permission for background work from today, with what it already allows and nothing more.',
    purpose: 'Use when the user asks to keep a background job going longer. A revoked permission cannot be renewed; more access needs a new one.',
    input: {
      type: 'object',
      properties: {
        id,
        days: { type: 'integer', description: `How many days from today, ${DELEGATED_GRANT_DEFAULT_DAYS} when left out.`, minimum: 1, maximum: DELEGATED_GRANT_MAX_DAYS },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: `The permission: ${GRANT_FIELDS}.` }] },
    risk: 'write',
  }),
  coreOperation('core.myGrants.revoke', {
    routes: [{ method: 'POST', path: '/api/ai/my-grants/:id/revoke' }],
    summary: 'Ends a permission for background work at once and stops its job that waits for an approval.',
    purpose: 'Use when the user asks to stop a background job or take back what they allowed the assistant to do without them. It cannot be undone; a new permission is needed later.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'item', description: `The permission: ${GRANT_FIELDS}.` }] },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiGrants.list', {
    routes: [{ method: 'GET', path: '/api/ai/grants' }],
    summary: 'Lists the background permissions of all users with their owner and state, without what they contain (admins).',
    purpose: 'See who let the assistant work in the background, and which permissions are active, expired or revoked. Titles and values are never shown. For admins.',
    input: {
      type: 'object',
      properties: {
        page: { type: 'integer', description: 'Page number, from 1.', minimum: 1 },
        pageSize: { type: 'integer', description: 'Rows per page, at most 200; 50 when left out.', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items', description: 'Permissions, newest first: id, ownerUserId, ownerLabel (user name), subjectKind, maxRisk, operationCount, status, expiresAt, lastUsedAt, revokedAt, createdAt.' },
        { name: 'totalCount', description: 'How many there are in all.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiGrants.revoke', {
    routes: [{ method: 'POST', path: '/api/ai/grants/:id/revoke' }],
    summary: 'Ends any user\'s permission for background work at once (admins).',
    purpose: 'Stop the background work of a user\'s assistant, for example after a mistake or when they left. It cannot be undone. For admins.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
];
