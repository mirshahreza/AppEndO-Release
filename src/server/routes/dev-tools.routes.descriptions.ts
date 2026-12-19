import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the developer tools: api-talk.routes.ts (API Talk, the saved
 * HTTP request workshop), functions.routes.ts and server-functions.routes.ts (server function catalog,
 * runtime settings and per-user / per-role access) and docs.routes.ts (route documentation).
 *
 * Not operations (nonOperationRoutes.ts): writing server function code (create, package handler code)
 * and API Talk's free-form request, cURL and Postman imports (they carry credentials) are
 * `chat-excluded`; the Swagger pages, OpenAPI documents, the inbound MCP protocol endpoint and the dev
 * session banner are `plumbing`. Running any server function by id is a forbidden surface.
 *
 * Function routes use `:id([^/]+)` (ids may hold a dot), so those operations fill the path in `run()`.
 * Changing a saved request's URL or body can send its stored credential somewhere else, so request
 * create and update are `sensitive`.
 */

const collectionId = { type: 'string', description: 'API Talk collection id (from core.apiTalk.listCollections).', minLength: 1, maxLength: 120 } as const;
const folderId = { type: 'string', description: 'API Talk folder id (from core.apiTalk.listFolders).', minLength: 1, maxLength: 120 } as const;
const requestId = { type: 'string', description: 'Saved API Talk request id (from core.apiTalk.listRequests).', minLength: 1, maxLength: 120 } as const;
const httpMethod = {
  type: 'string',
  description: 'HTTP method of the request.',
  enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
} as const;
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
  // ---- API Talk: collections ----
  coreOperation('core.apiTalk.listCollections', {
    routes: [{ method: 'GET', path: '/api/api-talk/collections' }],
    summary: 'Lists the API Talk collections (groups of saved HTTP requests), sorted by name.',
    purpose: 'Find an API Talk collection by name before reading, renaming, duplicating or deleting it, or listing its requests.',
    lookupFor: 'API Talk collection',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Collections: id, name, description, auth (kind and whether a secret is stored; never the secret), createdAt, updatedAt, createdByUserId.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.getCollection', {
    routes: [{ method: 'GET', path: '/api/api-talk/collections/:id' }],
    summary: 'Reads one API Talk collection: its name, description and shared authentication settings.',
    purpose: 'Look at a collection\'s details; to see what is inside it use core.apiTalk.listFolders and core.apiTalk.listRequests.',
    input: { type: 'object', properties: { id: collectionId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'item', description: 'The collection: id, name, description, auth (kind, header name, whether a secret is stored), createdAt, updatedAt.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.createCollection', {
    routes: [{ method: 'POST', path: '/api/api-talk/collections' }],
    summary: 'Creates an empty API Talk collection with no authentication.',
    purpose: 'Start a new group of saved HTTP requests; to fill one from an OpenAPI spec use core.apiTalk.importOpenApi instead.',
    input: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the collection.', minLength: 1, maxLength: 200 },
        description: { type: 'string', description: 'Description of the collection.', maxLength: 2000 },
      },
      required: ['name'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.apiTalk.updateCollection', {
    routes: [{ method: 'PATCH', path: '/api/api-talk/collections/:id' }],
    summary: 'Renames an API Talk collection or changes its description.',
    purpose: 'Give a collection a better name or description; its authentication stays as it is.',
    input: {
      type: 'object',
      properties: {
        id: collectionId,
        name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 200 },
        description: { type: 'string', description: 'New description.', maxLength: 2000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.duplicateCollection', {
    routes: [{ method: 'POST', path: '/api/api-talk/collections/:id/duplicate' }],
    summary: 'Copies an API Talk collection with all its folders and requests.',
    purpose: 'Make a copy of a collection to try changes without touching the original.',
    input: { type: 'object', properties: { id: collectionId }, required: ['id'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.apiTalk.deleteCollection', {
    routes: [{ method: 'DELETE', path: '/api/api-talk/collections/:id' }],
    summary: 'Deletes an API Talk collection with all its folders, requests and stored credentials.',
    purpose: 'Remove a collection nobody needs; to remove one folder or request use core.apiTalk.deleteFolder or core.apiTalk.deleteRequest.',
    input: { type: 'object', properties: { id: collectionId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),

  // ---- API Talk: folders ----
  coreOperation('core.apiTalk.listFolders', {
    routes: [{ method: 'GET', path: '/api/api-talk/collections/:collectionId/folders' }],
    summary: 'Lists the folders of an API Talk collection.',
    purpose: 'Find a folder by name inside a collection before renaming, moving, duplicating or deleting it.',
    lookupFor: 'API Talk folder',
    input: { type: 'object', properties: { collectionId }, required: ['collectionId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'items', description: 'Folders: id, collectionId, parentFolderId (null at the top level), name, auth summary, sortOrder.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.createFolder', {
    routes: [{ method: 'POST', path: '/api/api-talk/collections/:collectionId/folders' }],
    summary: 'Creates a folder in an API Talk collection, at the top level or inside another folder.',
    purpose: 'Group saved requests of a collection.',
    input: {
      type: 'object',
      properties: {
        collectionId,
        name: { type: 'string', description: 'Name of the folder.', minLength: 1, maxLength: 200 },
        parentFolderId: { type: 'string', description: 'Folder to create it in (from core.apiTalk.listFolders); leave out for the top level.', minLength: 1, maxLength: 120 },
      },
      required: ['collectionId', 'name'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.apiTalk.updateFolder', {
    routes: [{ method: 'PATCH', path: '/api/api-talk/folders/:id' }],
    summary: 'Renames an API Talk folder, moves it under another folder or changes its position.',
    purpose: 'Tidy up the folders of a collection; its authentication stays as it is.',
    input: {
      type: 'object',
      properties: {
        id: folderId,
        name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 200 },
        parentFolderId: { type: 'string', description: 'Folder to move it into (from core.apiTalk.listFolders, same collection).', minLength: 1, maxLength: 120 },
        sortOrder: { type: 'integer', description: 'Position among its sibling folders, starting at 0.', minimum: 0 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.duplicateFolder', {
    routes: [{ method: 'POST', path: '/api/api-talk/folders/:id/duplicate' }],
    summary: 'Copies an API Talk folder with its sub-folders and requests.',
    purpose: 'Make a copy of a folder in the same collection.',
    input: { type: 'object', properties: { id: folderId }, required: ['id'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.apiTalk.deleteFolder', {
    routes: [{ method: 'DELETE', path: '/api/api-talk/folders/:id' }],
    summary: 'Deletes an API Talk folder with its sub-folders, requests and stored credentials.',
    purpose: 'Remove a folder; to remove the whole collection use core.apiTalk.deleteCollection.',
    input: { type: 'object', properties: { id: folderId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),

  // ---- API Talk: requests ----
  coreOperation('core.apiTalk.listRequests', {
    routes: [{ method: 'GET', path: '/api/api-talk/collections/:collectionId/requests' }],
    summary: 'Lists the saved requests of an API Talk collection, optionally of one folder only.',
    purpose: 'Find a saved HTTP request by name before reading, running, editing or deleting it.',
    lookupFor: 'API Talk request',
    input: {
      type: 'object',
      properties: {
        collectionId,
        folderId: { type: 'string', description: 'Only requests in this folder (from core.apiTalk.listFolders); "null" for requests at the top level; leave out for all.', minLength: 1, maxLength: 120 },
      },
      required: ['collectionId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items', description: 'Requests: id, collectionId, folderId, name, method, url, queryParams, headers, bodyMode, bodyRaw, auth summary, assertions, sortOrder.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.getRequest', {
    routes: [{ method: 'GET', path: '/api/api-talk/requests/:id' }],
    summary: 'Reads one saved API Talk request: method, URL, query, headers, body, auth kind and assertions.',
    purpose: 'Look at how a saved request is set up before running or changing it.',
    input: { type: 'object', properties: { id: requestId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'item', description: 'The request: id, collectionId, folderId, name, method, url, queryParams, headers, bodyMode, bodyRaw, bodyForm, auth (kind and whether a secret is stored), assertions.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.createRequest', {
    routes: [{ method: 'POST', path: '/api/api-talk/collections/:collectionId/requests' }],
    summary: 'Saves a new HTTP request in an API Talk collection; it uses the collection\'s or folder\'s authentication.',
    purpose: 'Add a request to a collection so it can be run again later with core.apiTalk.runRequest.',
    input: {
      type: 'object',
      properties: {
        collectionId,
        name: { type: 'string', description: 'Name of the request.', minLength: 1, maxLength: 200 },
        method: httpMethod,
        url: { type: 'string', description: 'Full URL, such as https://api.example.com/orders; {{name}} placeholders are allowed.', minLength: 1, maxLength: 4000 },
        folderId: { type: 'string', description: 'Folder to put it in (from core.apiTalk.listFolders); leave out for the top level.', minLength: 1, maxLength: 120 },
        bodyMode: { type: 'string', description: 'Kind of body: none (default), json or raw text.', enum: ['none', 'json', 'raw'] },
        bodyRaw: { type: 'string', description: 'Request body text; JSON text when bodyMode is json.', maxLength: 100000 },
      },
      required: ['collectionId', 'name', 'method', 'url'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.apiTalk.updateRequest', {
    routes: [{ method: 'PATCH', path: '/api/api-talk/requests/:id' }],
    summary: 'Changes a saved API Talk request\'s name, method, URL, body or folder.',
    purpose: 'Fix or move a saved request; its headers, assertions and authentication stay as they are.',
    input: {
      type: 'object',
      properties: {
        id: requestId,
        name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 200 },
        method: httpMethod,
        url: { type: 'string', description: 'New full URL.', minLength: 1, maxLength: 4000 },
        folderId: { type: 'string', description: 'Folder to move it into (from core.apiTalk.listFolders, same collection).', minLength: 1, maxLength: 120 },
        bodyMode: { type: 'string', description: 'Kind of body: none, json or raw text.', enum: ['none', 'json', 'raw'] },
        bodyRaw: { type: 'string', description: 'New body text.', maxLength: 100000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.apiTalk.duplicateRequest', {
    routes: [{ method: 'POST', path: '/api/api-talk/requests/:id/duplicate' }],
    summary: 'Copies a saved API Talk request in the same collection.',
    purpose: 'Start a variant of a request without changing the original.',
    input: { type: 'object', properties: { id: requestId }, required: ['id'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.apiTalk.deleteRequest', {
    routes: [{ method: 'DELETE', path: '/api/api-talk/requests/:id' }],
    summary: 'Deletes a saved API Talk request and its stored credential.',
    purpose: 'Remove one saved request from a collection.',
    input: { type: 'object', properties: { id: requestId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.apiTalk.runRequest', {
    routes: [{ method: 'POST', path: '/api/api-talk/requests/:id/run' }],
    summary: 'Sends a saved API Talk request to its outside service and returns the response and assertion results.',
    purpose: 'Call a saved HTTP request, such as "run the get orders request"; the request may change data in the outside service.',
    input: { type: 'object', properties: { id: requestId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'status', description: 'HTTP status code of the response.' },
        { name: 'headers', description: 'Response headers.' },
        { name: 'body', description: 'Response body (parsed JSON or text, possibly truncated).' },
        { name: 'durationMs', description: 'Time the call took, in milliseconds.' },
        { name: 'assertionResults', description: 'Pass or fail of each saved assertion, when the request has any.' },
      ],
    },
    risk: 'sensitive',
    tags: ['open-world'],
  }),
  coreOperation('core.apiTalk.importOpenApi', {
    routes: [{ method: 'POST', path: '/api/api-talk/import/openapi' }],
    summary: 'Imports the operations of an OpenAPI spec as saved requests, into a new or an existing API Talk collection.',
    purpose: 'Fill API Talk from an API\'s OpenAPI (Swagger) document, given by URL or as text.',
    input: {
      type: 'object',
      properties: {
        specUrl: { type: 'string', description: 'Public URL of the OpenAPI JSON or YAML document; used when specText is empty.', minLength: 1, maxLength: 4000 },
        specText: { type: 'string', description: 'The OpenAPI document itself, as JSON or YAML text.', maxLength: 2000000 },
        targetCollectionId: { type: 'string', description: 'Existing collection to add the requests to (from core.apiTalk.listCollections); leave out to create a new collection named after the spec.', minLength: 1, maxLength: 120 },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'collectionId', description: 'Collection the requests were added to.' },
        { name: 'requestCount', description: 'Number of requests created.' },
      ],
    },
    risk: 'write',
    tags: ['open-world'],
  }),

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
