import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of the read side of settings.routes.ts and
 * settings-attributes.routes.ts, plus dashboard.routes.ts and about.routes.ts. All admin-only except
 * About. Chat does not change platform settings (Q3: writes stay undescribed). The whole settings file
 * and the security settings may carry secrets and are `chat-excluded` (nonOperationRoutes.ts).
 */

export const SETTINGS_READ_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.settings.attributes', {
    routes: [{ method: 'GET', path: '/api/settings/attributes' }],
    summary: 'Lists the attributes defined for users or for roles, such as department or region (admins).',
    purpose: 'Answer "which attributes can a user have".',
    lookupFor: 'attribute definition',
    input: {
      type: 'object',
      properties: { scope: { type: 'string', description: 'USER for user attributes, ROLE for role attributes.', enum: ['USER', 'ROLE'] } },
      required: ['scope'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.profileFields', {
    routes: [{ method: 'GET', path: '/api/settings/attributes/profile-fields' }],
    summary: 'Lists the profile fields and whether users may edit each one themselves (admins).',
    purpose: 'Answer "can users change their own phone number".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.sessionContext', {
    routes: [{ method: 'GET', path: '/api/settings/session-context' }],
    summary: 'Lists the values put in every user\'s session context, used by policies and defaults (admins).',
    purpose: 'See which user facts rules can rely on.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.performance', {
    routes: [{ method: 'GET', path: '/api/settings/performance' }],
    summary: 'Reads the performance settings: database pool sizes, SQL Server memory and cache times (admins).',
    purpose: 'Answer "how big is the database pool".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.apiExposure', {
    routes: [{ method: 'GET', path: '/api/settings/api-exposure/status' }],
    summary: 'Reads which APIs are open to the internet and which are internal only, with rate limits (admins).',
    purpose: 'Answer "is the public API exposed".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dashboard.summary', {
    routes: [{ method: 'GET', path: '/api/dashboard/summary' }],
    summary: 'Reads the admin dashboard summary: platform health, recent log activity and jobs, and the next scheduled run (admins).',
    purpose: 'Answer "how is the platform doing".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.about.get', {
    routes: [{ method: 'GET', path: '/api/about' }],
    summary: 'Reads the product name, version, build, installed packages and last migration.',
    purpose: 'Answer "which version are we on".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
];
