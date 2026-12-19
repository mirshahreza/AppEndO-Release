import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of the everyday side of data-api.routes.ts
 * (definitions), data-sources.routes.ts and http-connections.routes.ts. All admin-only.
 *
 * - Data API: list, read, publish, unpublish an API definition. Trying one (`/try`) runs it as any
 *   test user, admins included, so it is `chat-excluded` like impersonation. Building and editing
 *   definitions and models stays undescribed (Q3).
 * - Data sources: list them (passwords are never returned, only `hasPassword`) and test the
 *   connection, and test the read-only login of the assistant (#31 decision 15). Objects, DDL,
 *   truncate, raw queries and saving the read-only login stay undescribed.
 * - HTTP connections: list, read (secrets live in the vault and are never returned) and call one of
 *   the connection's operations, which reaches an outside service (`open-world`).
 */

const dataApiId = { type: 'string', description: 'Data API id (from core.dataApi.list).', minLength: 1, maxLength: 200 } as const;
const dataSourceId = { type: 'string', description: 'Data source id (from core.dataSources.list).', minLength: 1, maxLength: 200 } as const;
const connectionId = { type: 'string', description: 'HTTP connection id (from core.httpConnections.list).', minLength: 1, maxLength: 200 } as const;
const jsonText = (description: string) => ({ type: 'string', description: `${description} As JSON text, such as {"id": 12}.`, maxLength: 20000 } as const);

const parseJson = (raw: unknown, name: string): { ok: true; value: unknown } | { ok: false; error: string } => {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, error: `${name} is not valid JSON.` };
  }
};

export const DATA_INTEGRATION_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.dataApi.list', {
    routes: [{ method: 'GET', path: '/api/data-api/definitions' }],
    summary: 'Lists the Data APIs (REST endpoints built on data models) with their publish state (admins).',
    purpose: 'Answer "which APIs do we expose", "is the orders API published".',
    lookupFor: 'Data API',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataApi.get', {
    routes: [{ method: 'GET', path: '/api/data-api/definitions/:id' }],
    summary: 'Reads one Data API definition: its endpoints, model and access (admins).',
    purpose: 'See what a Data API offers.',
    input: { type: 'object', properties: { id: dataApiId }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataApi.publish', {
    routes: [{ method: 'POST', path: '/api/data-api/definitions/:id/publish' }],
    summary: 'Publishes a Data API so its endpoints answer (admins).',
    purpose: 'Put an API live.',
    input: { type: 'object', properties: { id: dataApiId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataApi.unpublish', {
    routes: [{ method: 'POST', path: '/api/data-api/definitions/:id/unpublish' }],
    summary: 'Unpublishes a Data API so its endpoints stop answering (admins).',
    purpose: 'Take an API offline.',
    input: { type: 'object', properties: { id: dataApiId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.list', {
    routes: [{ method: 'GET', path: '/api/data-sources' }],
    summary: 'Lists the databases the platform connects to, with host, type and status; never their passwords (admins).',
    purpose: 'Answer "which databases are connected".',
    lookupFor: 'data source',
    input: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part of the name.', maxLength: 200 },
        type: { type: 'string', description: 'Database type, such as SQL Server, PostgreSQL or MySQL.', maxLength: 50 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.test', {
    routes: [{ method: 'POST', path: '/api/data-sources/:id/test' }],
    summary: 'Tests the connection to one database (admins).',
    purpose: 'Answer "can we reach the reporting database".',
    input: { type: 'object', properties: { id: dataSourceId }, required: ['id'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.testReadOnlyAccess', {
    routes: [{ method: 'POST', path: '/api/data-sources/:id/read-only-access/test' }],
    summary: 'Tests the saved read-only login the assistant uses for SQL queries on one database and reports whether it can write and which allowed schemas it can read (admins).',
    purpose: 'Answer "can the assistant query the reporting database" or "is the assistant login really read-only". It runs permission checks only, never a write. Not for the main connection: use core.dataSources.test.',
    input: { type: 'object', properties: { id: dataSourceId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'status', description: 'connected when the read-only login could sign in, error when it could not.' },
        { name: 'message', description: 'Plain summary of the result.' },
        { name: 'canWrite', description: 'True when the login can change data or objects; null when it could not connect.' },
        { name: 'writePermissions', description: 'What gives it write access, such as db_owner or INSERT on a schema.' },
        { name: 'readableSchemas', description: 'Allowed schemas the login can read.' },
        { name: 'unreadableSchemas', description: 'Allowed schemas the login cannot read.' },
      ],
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.testAll', {
    routes: [{ method: 'POST', path: '/api/data-sources/test-all' }],
    summary: 'Tests the connection to every database (admins).',
    purpose: 'Check that all databases are reachable.',
    input: NO_INPUT,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.httpConnections.list', {
    routes: [{ method: 'GET', path: '/api/http-connections' }],
    summary: 'Lists the outside HTTP services the platform can call; never their secrets (admins).',
    purpose: 'Find a connection before calling it.',
    lookupFor: 'HTTP connection',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.httpConnections.get', {
    routes: [{ method: 'GET', path: '/api/http-connections/:id' }],
    summary: 'Reads one HTTP connection with the operations its API offers (admins).',
    purpose: 'Find the operation id to call.',
    input: { type: 'object', properties: { id: connectionId }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.httpConnections.call', {
    routes: [{ method: 'POST', path: '/api/http-connections/:id/call' }],
    summary: 'Calls one operation of an outside HTTP service through its saved connection (admins).',
    purpose: 'Get data from, or send data to, a connected service.',
    input: {
      type: 'object',
      properties: {
        id: connectionId,
        operationId: { type: 'string', description: 'Operation of the connected API (from core.httpConnections.get).', minLength: 1, maxLength: 200 },
        pathParamsJson: jsonText('Values for the path parameters.'),
        queryJson: jsonText('Query string values.'),
        bodyJson: jsonText('Request body.'),
      },
      required: ['id', 'operationId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['open-world'],
    run: async (args, { dispatch }) => {
      const pathParams = parseJson(args.pathParamsJson, 'pathParamsJson');
      const query = parseJson(args.queryJson, 'queryJson');
      const body = parseJson(args.bodyJson, 'bodyJson');
      for (const parsed of [pathParams, query, body]) {
        if (!parsed.ok) return { statusCode: 400, body: { error: parsed.error } };
      }
      return dispatch({
        method: 'POST',
        path: `/api/http-connections/${encodeURIComponent(String(args.id))}/call`,
        body: {
          operationId: args.operationId,
          pathParams: pathParams.ok ? pathParams.value : undefined,
          query: query.ok ? query.value : undefined,
          body: body.ok ? body.value : undefined,
        },
      });
    },
  }),
];
