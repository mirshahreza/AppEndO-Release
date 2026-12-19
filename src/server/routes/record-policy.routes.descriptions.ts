import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of record-policy-admin.routes.ts. A record policy says
 * who may list, read, create, update or delete which rows of a data model; a binding attaches
 * policies to a model; dimensions are the scopes rules can test (org unit, region…). Chat reads
 * policies and explains access; it may remove a policy or a binding (admins). Writing a policy or a
 * binding is a whole rule document, done in its editor, and stays undescribed.
 */

const edgeModelId = { type: 'string', description: 'Data model id (edgeModelId in core.recordPolicy.policies).', minLength: 1, maxLength: 200 } as const;
const policyId = { type: 'string', description: 'Policy id (from core.recordPolicy.policies).', minLength: 1, maxLength: 200 } as const;

export const RECORD_POLICY_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.recordPolicy.policies', {
    routes: [{ method: 'GET', path: '/api/record-policy/policies' }],
    summary: 'Lists record policies, all or those of one data model.',
    purpose: 'Answer "which rules limit who sees orders".',
    lookupFor: 'record policy',
    input: { type: 'object', properties: { edgeModelId: { ...edgeModelId, description: 'Only the policies of this data model.' } }, additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.policy', {
    routes: [{ method: 'GET', path: '/api/record-policy/policies/:id' }],
    summary: 'Reads one record policy with its rules.',
    purpose: 'See exactly who a policy lets in.',
    input: { type: 'object', properties: { id: policyId }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.binding', {
    routes: [{ method: 'GET', path: '/api/record-policy/bindings/:edgeModelId' }],
    summary: 'Reads which policies are attached to a data model.',
    purpose: 'Answer "is the orders model protected by a policy".',
    input: { type: 'object', properties: { edgeModelId }, required: ['edgeModelId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.explain', {
    routes: [{ method: 'GET', path: '/api/record-policy/explain' }],
    summary: 'Explains, for me, which rows of a data model a policy lets me list, read, create, update or delete, and why (admins).',
    purpose: 'Debug "why can\'t I see this record".',
    input: {
      type: 'object',
      properties: {
        edgeModelId,
        action: { type: 'string', description: 'Which action to explain (default list).', enum: ['list', 'read', 'create', 'update', 'delete'] },
      },
      required: ['edgeModelId'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.dimensions', {
    routes: [{ method: 'GET', path: '/api/record-policy/dimensions' }],
    summary: 'Lists the scope dimensions policy rules can use, such as org unit or region.',
    purpose: 'Find what a rule can test.',
    lookupFor: 'scope dimension',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.dimension', {
    routes: [{ method: 'GET', path: '/api/record-policy/dimensions/:key' }],
    summary: 'Reads one scope dimension.',
    purpose: 'See how one dimension is defined.',
    input: { type: 'object', properties: { key: { type: 'string', description: 'Dimension key (from core.recordPolicy.dimensions).', minLength: 1, maxLength: 100 } }, required: ['key'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordPolicy.deletePolicy', {
    routes: [{ method: 'DELETE', path: '/api/record-policy/policies/:id' }],
    summary: 'Deletes a record policy (admins).',
    purpose: 'Remove a rule that is no longer wanted.',
    input: { type: 'object', properties: { id: policyId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.recordPolicy.deleteBinding', {
    routes: [{ method: 'DELETE', path: '/api/record-policy/bindings/:edgeModelId' }],
    summary: 'Detaches every policy from a data model (admins).',
    purpose: 'Stop a model from being filtered by policies.',
    input: { type: 'object', properties: { edgeModelId }, required: ['edgeModelId'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
