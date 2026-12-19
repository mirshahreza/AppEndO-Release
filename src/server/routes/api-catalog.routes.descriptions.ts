import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import {
  API_CATALOG_QUOTA_MAX_WINDOW_SECONDS,
  API_CATALOG_QUOTA_SCOPE_KINDS,
  API_CATALOG_QUOTA_TARGETS,
  BUILT_IN_CATALOG_ID,
  OPERATION_RISKS,
} from '../../shared/api/contracts/api-catalog/types';

/** #321 — description contract of the API catalog admin routes (api-catalog.routes.ts). Settings-class: changes are sensitive. */

const key = (id: string, part: 'title' | 'examples') => `apiCatalog.ops.${id}.${part}`;

const describe = (
  id: string,
  rest: Omit<OperationDefinition, 'id' | 'catalogId' | 'titleKey' | 'examplesKey'>,
): OperationDefinition => ({
  id, catalogId: BUILT_IN_CATALOG_ID, titleKey: key(id, 'title'), examplesKey: key(id, 'examples'), ...rest,
});

const empty = { type: 'object', properties: {}, additionalProperties: false } as const;

/** #582 — fields of one call quota rule (quotaBodySchema in apiCatalogAdmin.service.ts). */
const quotaFields = {
  scopeKind: { type: 'string', description: 'Who the rule counts: everyone, one role, or one user.', enum: API_CATALOG_QUOTA_SCOPE_KINDS },
  scopeValue: { type: 'string', description: 'Role name for role, user id for user, empty for everyone.', maxLength: 128 },
  target: { type: 'string', description: 'operation: EndO chat operations (pattern = operation id). proxy: outbound proxy calls (pattern = catalog id).', enum: API_CATALOG_QUOTA_TARGETS },
  pattern: { type: 'string', description: '*, an exact id, or a prefix ending in .* such as core.users.*', minLength: 1, maxLength: 200 },
  maxCalls: { type: 'integer', description: 'Most calls each matching user may make in the window.', minimum: 1, maximum: 1000000 },
  windowSeconds: { type: 'integer', description: 'Window length in seconds, e.g. 3600 for one hour.', minimum: 1, maximum: API_CATALOG_QUOTA_MAX_WINDOW_SECONDS },
  enabled: { type: 'boolean', description: 'false keeps the rule but stops counting it.' },
} as const;
const quotaRequired = ['scopeKind', 'target', 'pattern', 'maxCalls', 'windowSeconds'];

export const API_CATALOG_ADMIN_OPERATIONS: OperationDefinition[] = [
  describe('core.apiCatalog.getSettings', {
    routes: [{ method: 'GET', path: '/api/api-catalog/settings' }],
    summary: 'Shows whether EndO may run operations and which catalogs are attached.',
    purpose: 'Answer questions about the API catalog switch and catalogs.',
    input: empty,
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.setEnabled', {
    routes: [{ method: 'PUT', path: '/api/api-catalog/settings' }],
    summary: 'Turns the whole API catalog layer on or off for EndO.',
    purpose: 'Stop or allow EndO doing things in the app by chat, for everyone.',
    input: {
      type: 'object',
      properties: { enabled: { type: 'boolean', description: 'true to allow, false to stop.' } },
      required: ['enabled'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.setAttached', {
    routes: [{ method: 'PATCH', path: '/api/api-catalog/catalogs/:id/attached' }],
    summary: 'Attaches or detaches one API catalog.',
    purpose: 'Hide or show every operation of a catalog (for example the built-in "core" catalog).',
    input: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Catalog id, e.g. core.', minLength: 1 },
        attached: { type: 'boolean', description: 'true to attach, false to detach.' },
      },
      required: ['id', 'attached'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.listOperations', {
    routes: [{ method: 'GET', path: '/api/api-catalog/operations' }],
    summary: 'Lists every catalog operation with its risk and admin override.',
    purpose: 'Answer which operations exist and which are disabled or stricter.',
    input: empty,
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.setOverride', {
    routes: [{ method: 'PUT', path: '/api/api-catalog/operations/:id/override' }],
    summary: 'Disables an operation or makes its risk stricter.',
    purpose: 'Limit one operation without touching the others. An override can never make an operation looser.',
    input: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Operation id, e.g. core.users.delete.', minLength: 1 },
        disabled: { type: 'boolean', description: 'true hides the operation from EndO.' },
        risk: { type: 'string', description: 'Stricter risk, or leave out for the contract default.', enum: OPERATION_RISKS },
      },
      required: ['id', 'disabled'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => dispatch({
      method: 'PUT',
      path: `/api/api-catalog/operations/${encodeURIComponent(String(args.id))}/override`,
      body: { disabled: args.disabled, risk: args.risk ?? null },
    }),
  }),
  describe('core.apiCatalog.callLog', {
    routes: [{ method: 'GET', path: '/api/api-catalog/call-log' }],
    summary: 'Lists the operations EndO ran, newest first, with redacted arguments and outcome.',
    purpose: 'Audit what was done by chat: who, which operation, approved or not, and the result.',
    input: {
      type: 'object',
      properties: {
        page: { type: 'integer', description: 'Page number, from 1.', minimum: 1 },
        pageSize: { type: 'integer', description: 'Rows per page (default 50).', minimum: 1, maximum: 200 },
        operationId: { type: 'string', description: 'Only this operation (prefix match).' },
        outcome: { type: 'string', description: 'Only this outcome (replayed: an idempotency key matched, nothing ran again).', enum: ['ok', 'refused', 'error', 'replayed'] },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.listQuotas', {
    routes: [{ method: 'GET', path: '/api/api-catalog/quotas' }],
    summary: 'Lists the call quotas: how many operations or proxy calls each user may make per time window.',
    purpose: 'Answer which limits apply to EndO chat operations and outbound API calls.',
    input: empty,
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.createQuota', {
    routes: [{ method: 'POST', path: '/api/api-catalog/quotas' }],
    summary: 'Adds a call quota for everyone, one role or one user.',
    purpose: 'Limit how often operations (or a group of them) or proxy calls can run, per user.',
    input: { type: 'object', properties: quotaFields, required: quotaRequired, additionalProperties: false },
    risk: 'sensitive',
  }),
  describe('core.apiCatalog.updateQuota', {
    routes: [{ method: 'PUT', path: '/api/api-catalog/quotas/:id' }],
    summary: 'Changes a call quota (send every field).',
    purpose: 'Raise, lower, pause or retarget an existing limit.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Quota id (from core.apiCatalog.listQuotas).', minLength: 1 }, ...quotaFields },
      required: ['id', ...quotaRequired, 'enabled'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.deleteQuota', {
    routes: [{ method: 'DELETE', path: '/api/api-catalog/quotas/:id' }],
    summary: 'Removes a call quota.',
    purpose: 'Lift a limit completely.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Quota id (from core.apiCatalog.listQuotas).', minLength: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  describe('core.apiCatalog.listConnectionFamilies', {
    routes: [{ method: 'GET', path: '/api/api-catalog/connection-families' }],
    summary: 'Lists admin-defined connection families for external API catalogs.',
    purpose: 'See which OAuth or API-key families users may connect.',
    input: empty,
    risk: 'read',
    tags: ['idempotent'],
  }),
  describe('core.apiCatalog.createConnectionFamily', {
    routes: [{ method: 'POST', path: '/api/api-catalog/connection-families' }],
    summary: 'Creates a connection family (OAuth or API key template) for a catalog.',
    purpose: 'Let users connect delegated credentials to an external catalog.',
    input: {
      type: 'object',
      properties: {
        catalogId: { type: 'string', description: 'Catalog the family belongs to.' },
        slug: { type: 'string', description: 'Lowercase id, letters, digits and hyphens.' },
        titleKey: { type: 'string', description: 'Culture key of the family title.' },
        authKind: { type: 'string', description: 'How users connect.', enum: ['oauth2_auth_code', 'api_key'] },
        baseUrl: { type: 'string', description: 'HTTPS base URL of the external API.' },
        enabled: { type: 'boolean', description: 'Whether users may connect.' },
        config: { type: 'object', description: 'OAuth or API key template for the chosen auth kind.' },
        adminSecret: { type: 'string', description: 'OAuth client secret (OAuth families only).' },
      },
      required: ['catalogId', 'slug', 'titleKey', 'authKind', 'baseUrl', 'config'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    secretFields: ['adminSecret'],
  }),
  describe('core.apiCatalog.updateConnectionFamily', {
    routes: [{ method: 'PATCH', path: '/api/api-catalog/connection-families/:id' }],
    summary: 'Updates a connection family metadata or auth template.',
    purpose: 'Change scopes, URLs, or disable a family without deleting user connections.',
    input: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Connection family id.' },
        titleKey: { type: 'string', description: 'Culture key of the family title.' },
        baseUrl: { type: 'string', description: 'HTTPS base URL of the external API.' },
        enabled: { type: 'boolean', description: 'Whether users may connect.' },
        config: { type: 'object', description: 'OAuth or API key template.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  describe('core.apiCatalog.deleteConnectionFamily', {
    routes: [{ method: 'DELETE', path: '/api/api-catalog/connection-families/:id' }],
    summary: 'Deletes a connection family and its admin secrets.',
    purpose: 'Retire a provider family from the catalog.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Family id.', minLength: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
