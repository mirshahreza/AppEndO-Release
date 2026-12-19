import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';
import { attributeFields, setOneAttribute } from './users.routes.descriptions';

/**
 * #321 Phase 2 wave 2 — description contract of profile.routes.ts: the signed-in user's own profile.
 * Chat reads it and changes only what the admins made editable for users (editable profile fields
 * and editable attributes), one field at a time. `PUT /api/profile` and `PUT /api/profile/me` replace
 * the whole profile and stay undescribed until a partial update exists (spec, Out of Scope). Grid
 * and dashboard layouts are marked `plumbing`.
 */

export const PROFILE_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.profile.get', {
    routes: [{ method: 'GET', path: '/api/profile' }],
    summary: 'Reads my profile and account details.',
    purpose: 'Answer "what is my email on file", "what is my name in the system".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.profile.attributesSummary', {
    routes: [{ method: 'GET', path: '/api/profile/me/attributes-summary' }],
    summary: 'Reads the attributes set on me, such as my department or region.',
    purpose: 'Answer "which unit am I in".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.profile.linkedIdentities', {
    routes: [{ method: 'GET', path: '/api/profile/me/linked-identities' }],
    summary: 'Lists the outside sign-ins linked to my account (such as Google).',
    purpose: 'Answer "which accounts can I sign in with".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.profile.editableFields', {
    routes: [{ method: 'GET', path: '/api/profile/me/editable-fields' }],
    summary: 'Lists the profile fields I may change myself, with their current value.',
    purpose: 'Find which of my details I can edit.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Fields with profileField, label, value and whether they can be edited now.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.profile.setField', {
    routes: [{ method: 'PUT', path: '/api/profile/me/editable-fields' }],
    summary: 'Changes one of my profile fields that users may edit, such as my phone number.',
    purpose: 'Update my own details.',
    input: {
      type: 'object',
      properties: {
        profileField: { type: 'string', description: 'The field (profileField from core.profile.editableFields).', minLength: 1, maxLength: 100 },
        value: { type: 'string', description: 'New value; leave out to clear the field.', maxLength: 2000 },
      },
      required: ['profileField'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: (args, { dispatch }) => dispatch({
      method: 'PUT',
      path: '/api/profile/me/editable-fields',
      body: { fields: [{ profileField: args.profileField, value: args.value ?? null }] },
    }),
  }),
  coreOperation('core.profile.editableAttributes', {
    routes: [{ method: 'GET', path: '/api/profile/me/editable-attributes' }],
    summary: 'Lists the attributes I may set on myself, with their current value.',
    purpose: 'Find which of my attributes I can change.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.profile.setAttribute', {
    routes: [{ method: 'GET', path: '/api/profile/me/editable-attributes' }, { method: 'PUT', path: '/api/profile/me/editable-attributes' }],
    summary: 'Sets one attribute on myself that users may edit.',
    purpose: 'Change one of my own attributes, such as my preferred region.',
    input: {
      type: 'object',
      properties: {
        ...attributeFields,
        attributeKey: { ...attributeFields.attributeKey, description: 'Key of the attribute (from core.profile.editableAttributes).' },
      },
      required: ['attributeKey'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: setOneAttribute(() => '/api/profile/me/editable-attributes'),
  }),
];
