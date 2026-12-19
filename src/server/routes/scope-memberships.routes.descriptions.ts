import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the scope-membership routes (scope-memberships.routes.ts).
 * A scope membership puts a user or a role on a node of a scope tree (organization chart,
 * geographic divisions, …); Record Policy uses it to decide which records they see. Every change is
 * `sensitive`.
 */

const dimensionKey = {
  type: 'string',
  description: 'Scope tree: "org" (organization chart), "geo" (geographic divisions), or another registered dimension key.',
  minLength: 1,
  maxLength: 64,
} as const;

const nodeId = {
  type: 'string',
  description: 'Base info id of the node in that tree (from core.baseInfo.tree or core.baseInfo.children).',
  minLength: 1,
  maxLength: 64,
} as const;

const membershipId = { type: 'integer', description: 'Id of the membership (from the matching list operation).', minimum: 1 } as const;

export const SCOPE_MEMBERSHIP_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.scopeMemberships.list', {
    routes: [{ method: 'GET', path: '/api/scope-memberships' }],
    summary: 'Lists the users placed on scope tree nodes: on one node, for one user, or for the whole tree.',
    purpose: 'See who belongs to a unit or region, or which units a user belongs to.',
    lookupFor: 'scope membership',
    input: {
      type: 'object',
      properties: {
        dimensionKey,
        nodeId: { ...nodeId, description: 'Only members of this node.' },
        userId: { type: 'integer', description: 'Only the nodes of this user (from core.users.list).', minimum: 1 },
      },
      required: ['dimensionKey'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Memberships: id, userId, nodeId, dimensionKey.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scopeMemberships.history', {
    routes: [{ method: 'GET', path: '/api/scope-memberships/events' }],
    summary: 'Lists who was added to or removed from a node, newest first.',
    purpose: 'Answer "who added X to this unit, and when".',
    input: {
      type: 'object',
      properties: { dimensionKey, nodeId, limit: { type: 'integer', description: 'Most rows (default 50).', minimum: 1, maximum: 200 } },
      required: ['dimensionKey', 'nodeId'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scopeMemberships.add', {
    routes: [{ method: 'POST', path: '/api/scope-memberships' }],
    summary: 'Places a user on a scope tree node.',
    purpose: 'Make a user a member of a unit or region, so Record Policy gives them that scope.',
    input: {
      type: 'object',
      properties: { dimensionKey, nodeId, userId: { type: 'integer', description: 'The user (from core.users.list).', minimum: 1 } },
      required: ['dimensionKey', 'nodeId', 'userId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.scopeMemberships.remove', {
    routes: [{ method: 'DELETE', path: '/api/scope-memberships/:id' }],
    summary: 'Removes a user from a scope tree node.',
    purpose: 'Take a user out of a unit or region.',
    input: { type: 'object', properties: { id: membershipId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.scopeMemberships.listRoles', {
    routes: [{ method: 'GET', path: '/api/scope-memberships/roles' }],
    summary: 'Lists the roles placed on a scope tree node.',
    purpose: 'See which roles belong to a unit or region.',
    lookupFor: 'scope role membership',
    input: { type: 'object', properties: { dimensionKey, nodeId }, required: ['dimensionKey', 'nodeId'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Role memberships: id, roleName, nodeId.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scopeMemberships.roleHistory', {
    routes: [{ method: 'GET', path: '/api/scope-memberships/roles/events' }],
    summary: 'Lists which roles were added to or removed from a node, newest first.',
    purpose: 'Answer "who gave this role to this unit, and when".',
    input: {
      type: 'object',
      properties: { dimensionKey, nodeId, limit: { type: 'integer', description: 'Most rows (default 50).', minimum: 1, maximum: 200 } },
      required: ['dimensionKey', 'nodeId'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scopeMemberships.addRole', {
    routes: [{ method: 'POST', path: '/api/scope-memberships/roles' }],
    summary: 'Places a role on a scope tree node; every user with the role gets that scope.',
    purpose: 'Give everyone in a role the scope of a unit or region.',
    input: {
      type: 'object',
      properties: { dimensionKey, nodeId, roleName: { type: 'string', description: 'Role name (from core.roles.list).', minLength: 1, maxLength: 100 } },
      required: ['dimensionKey', 'nodeId', 'roleName'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.scopeMemberships.removeRole', {
    routes: [{ method: 'DELETE', path: '/api/scope-memberships/roles/:id' }],
    summary: 'Removes a role from a scope tree node.',
    purpose: 'Take a role out of a unit or region.',
    input: { type: 'object', properties: { id: membershipId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
