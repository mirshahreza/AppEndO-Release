import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the developer tools: functions.routes.ts and
 * server-functions.routes.ts (server function catalog, runtime settings and per-user / per-role access)
 * and docs.routes.ts (route documentation).
 *
 * Not operations (nonOperationRoutes.ts): writing server function code (create, package handler code)
 * is `chat-excluded`; the Swagger pages, OpenAPI documents, the inbound MCP protocol endpoint and the dev
 * session banner are `plumbing`. Running any server function by id is a forbidden surface.
 *
 * Function routes use `:id([^/]+)` (ids may hold a dot), so those operations fill the path in `run()`.
 */

const functionId = { type: 'string', description: 'Server function id (from core.serverFunctions.list).', minLength: 1, maxLength: 300 } as const;
const builtInFunctionId = { type: 'string', description: 'Built-in function id (from core.serverFunctions.listSystem, an item with isBuiltIn true).', minLength: 1, maxLength: 300 } as const;
const entityKind = {
  type: 'string',
  description: 'Whose access: users (a user) or roles (a role).',
  enum: ['users', 'roles'],
} as const;
const entityKey = {
  type: 'string',
  description: 'For users: the numeric user id (from core.users.list). For roles: the role name (from core.roles.list).',
  minLength: 1,
  maxLength: 200,
} as const;
const functionIds = (description: string) => ({
  type: 'array',
  description,
  items: { type: 'string' },
} as const);
const runtimeSettings = {
  enableLogs: { type: 'boolean', description: 'Write a log row for every call of this route.' },
  timeoutMs: { type: 'integer', description: 'Run time limit in milliseconds (100 to 15000).', minimum: 100, maximum: 15000 },
  memoryLimit: { type: 'integer', description: 'Memory limit in megabytes: 64, 128 or 256.', enum: [64, 128, 256] },
} as const;

const functionPath = (prefix: string, id: unknown): string => `${prefix}${encodeURIComponent(String(id))}`;

type EntityAccessEntry = { id: string; decision?: string; editable?: boolean };
type EntityAccessBody = { entries?: EntityAccessEntry[] };

export const DEV_TOOL_OPERATIONS: OperationDefinition[] = [
  // ---- Server functions ----
  coreOperation('core.serverFunctions.list', {
    routes: [{ method: 'GET', path: '/api/functions' }],
    summary: 'Lists the custom server functions (API routes built in Studio) with their route, folder and runtime settings.',
    purpose: 'Find a custom server function by name or path; built-in and package routes are listed by core.serverFunctions.listSystem.',
    lookupFor: 'server function',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Functions: id, name, folder, method, path, language, engine_type, timeout_ms, memory_limit, cache settings, enable_logs, access control, updated_at.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.serverFunctions.listSystem', {
    routes: [{ method: 'GET', path: '/api/functions/system' }],
    summary: 'Lists the built-in platform routes and installed package APIs with their runtime settings.',
    purpose: 'Find a built-in route to change its logging or limits; custom functions are listed by core.serverFunctions.list.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Routes: id, name, folder, method, path, isBuiltIn, packageId, enableLogs, timeoutMs, memoryLimit, cache settings, accessControl.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.serverFunctions.listUnused', {
    routes: [{ method: 'GET', path: '/api/functions/catalog/unused' }],
    summary: 'Lists custom server functions that no page or workflow refers to, with when each was last called.',
    purpose: 'Find server functions that look unused before cleaning them up.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'functions', description: 'Unused functions: id, name, path, lastHitAt (ISO time of the last call, or null).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.serverFunctions.updateSettings', {
    routes: [{ method: 'PUT', path: '/api/functions/:id([^/]+)' }],
    summary: 'Changes the logging, time limit, memory limit or response cache of a custom server function.',
    purpose: 'Turn call logging on or off or tune the limits of a custom function; its code, route and access stay as they are. For built-in routes use core.serverFunctions.updateBuiltInSettings.',
    input: {
      type: 'object',
      properties: {
        id: functionId,
        ...runtimeSettings,
        cacheEnabled: { type: 'boolean', description: 'Cache the function\'s responses.' },
        cacheTtlMs: { type: 'integer', description: 'How long a cached response is kept, in milliseconds.', minimum: 0 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const { id, ...body } = args;
      return dispatch({ method: 'PUT', path: functionPath('/api/functions/', id), body });
    },
  }),
  coreOperation('core.serverFunctions.updateBuiltInSettings', {
    routes: [{ method: 'PUT', path: '/api/functions/builtin/:id([^/]+)' }],
    summary: 'Changes the logging, time limit or memory limit of a built-in platform route.',
    purpose: 'Turn call logging on or off for a built-in route; custom functions use core.serverFunctions.updateSettings.',
    input: {
      type: 'object',
      properties: { id: builtInFunctionId, ...runtimeSettings },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const { id, ...body } = args;
      return dispatch({ method: 'PUT', path: functionPath('/api/functions/builtin/', id), body });
    },
  }),
  coreOperation('core.serverFunctions.delete', {
    routes: [{ method: 'DELETE', path: '/api/functions/:id([^/]+)' }],
    summary: 'Deletes a custom server function and its API route.',
    purpose: 'Remove a custom function nobody uses (see core.serverFunctions.listUnused); built-in routes cannot be deleted.',
    input: { type: 'object', properties: { id: functionId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
    run: async (args, { dispatch }) => dispatch({ method: 'DELETE', path: functionPath('/api/functions/', args.id) }),
  }),
  coreOperation('core.serverFunctions.entityAccess', {
    routes: [{ method: 'GET', path: '/api/functions/entity-access/:entityKind/:entityKey' }],
    summary: 'Lists every server function with whether one user or role is explicitly allowed, denied or neither.',
    purpose: 'Answer "which APIs can this user or role call"; admins and developers bypass these checks (adminBypass).',
    input: {
      type: 'object',
      properties: { entityKind, entityKey },
      required: ['entityKind', 'entityKey'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'entityLabel', description: 'Username, email or role name of the user or role.' },
        { name: 'adminBypass', description: 'True when the user or role bypasses function access checks.' },
        { name: 'entries', description: 'Functions: id, name, method, path, folder, accessMode, decision (none, allow or deny), editable.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.serverFunctions.setEntityAccess', {
    routes: [
      { method: 'GET', path: '/api/functions/entity-access/:entityKind/:entityKey' },
      { method: 'PUT', path: '/api/functions/entity-access/:entityKind/:entityKey' },
    ],
    summary: 'Allows or denies one user or role on server functions, or clears their explicit decision.',
    purpose: 'Give a user or role access to specific APIs or take it away; functions not named keep their current decision.',
    input: {
      type: 'object',
      properties: {
        entityKind,
        entityKey,
        allow: functionIds('Function ids to allow (from core.serverFunctions.entityAccess).'),
        deny: functionIds('Function ids to deny (from core.serverFunctions.entityAccess).'),
        clear: functionIds('Function ids whose explicit allow or deny is removed.'),
      },
      required: ['entityKind', 'entityKey'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const path = `/api/functions/entity-access/${encodeURIComponent(String(args.entityKind))}/${encodeURIComponent(String(args.entityKey))}`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const decisions: Record<string, string> = {};
      for (const entry of (current.body as EntityAccessBody | null)?.entries ?? []) {
        if (entry.decision === 'allow' || entry.decision === 'deny') decisions[entry.id] = entry.decision;
      }
      const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
      for (const id of listOf(args.clear)) delete decisions[id];
      for (const id of listOf(args.allow)) decisions[id] = 'allow';
      for (const id of listOf(args.deny)) decisions[id] = 'deny';
      return dispatch({ method: 'PUT', path, body: { decisions } });
    },
  }),

  // ---- Route documentation ----
  coreOperation('core.apiDocs.listRoutes', {
    routes: [{ method: 'GET', path: '/api/docs/routes' }],
    summary: 'Lists the documented API routes I may call, with their method, path and folder.',
    purpose: 'Answer "which APIs are documented" or find a route\'s function id; to check when the docs were built use core.apiDocs.status.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Routes: id, name, folder, method, path, testPayload (sample request JSON), engineType (SANDBOX_JS or DATA_API), isBuiltIn.' },
        { name: 'count', description: 'Number of routes.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiDocs.status', {
    routes: [{ method: 'GET', path: '/api/docs/status' }],
    summary: 'Shows when the API documentation was last built and how many routes it covers.',
    purpose: 'Check whether the API docs are up to date before refreshing them with core.apiDocs.refresh.',
    input: {
      type: 'object',
      properties: {
        functionId: { type: 'string', description: 'Only this function\'s doc (id from core.apiDocs.listRoutes); leave out for all routes.', minLength: 1, maxLength: 300 },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'generatedAt', description: 'ISO time the documentation was built, or null.' },
        { name: 'routeCount', description: 'Number of documented routes.' },
        { name: 'scope', description: 'all, or function when one function was asked for.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiDocs.refresh', {
    routes: [{ method: 'POST', path: '/api/docs/refresh' }],
    summary: 'Rebuilds the API documentation (OpenAPI) from the current routes, for all routes or one function.',
    purpose: 'Bring the API docs up to date after routes or functions changed.',
    input: {
      type: 'object',
      properties: {
        functionId: { type: 'string', description: 'Rebuild only this function\'s doc (id from core.apiDocs.listRoutes); leave out for all routes.', minLength: 1, maxLength: 300 },
      },
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: '/api/docs/refresh',
      query: typeof args.functionId === 'string' ? { functionId: args.functionId } : {},
    }),
  }),
];
