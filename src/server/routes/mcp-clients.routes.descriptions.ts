import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/** #203 — description contract of mcp-clients.routes.ts. Making a key has no operation: only a person makes one, and its secret must not reach a chat. */

const id = { type: 'string', description: 'Id of the program\'s key, as listed.' } as const;
const CLIENT_FIELDS = 'id, name (the program), keyHint (last characters of the key), access (read or write), status (active, expired or revoked), expiresAt, lastUsedAt, createdAt';

export const MCP_CLIENTS_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.myMcpClients.list', {
    routes: [{ method: 'GET', path: '/api/ai/my-mcp-clients' }],
    summary: 'Lists the outside programs the current user connected over MCP, with the state of their keys.',
    purpose: 'Answer "which programs work with my account?", "when does that key expire?" or "when was it last used?". Only the caller\'s own programs are returned, never a key. The user connects a new program in the Left to the assistant window.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: `The user's programs, newest first: ${CLIENT_FIELDS}.` },
        { name: 'totalCount', description: 'How many there are.' },
        { name: 'mayConnect', description: 'Whether the admin lets programs of this user connect now.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.myMcpClients.revoke', {
    routes: [{ method: 'POST', path: '/api/ai/my-mcp-clients/:id/revoke' }],
    summary: 'Ends the key of one outside program of the current user at once.',
    purpose: 'Use when the user wants to disconnect a program or a key leaked. It cannot be undone; the program needs a new key later.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'item', description: `The program: ${CLIENT_FIELDS}.` }] },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiMcpClients.list', {
    routes: [{ method: 'GET', path: '/api/ai/mcp-clients' }],
    summary: 'Lists the outside programs of all users that connect over MCP, with their owner and state (admins).',
    purpose: 'See which programs work in whose name, with read or write access, and when each was last used. For admins.',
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
        { name: 'items', description: `Programs, newest first: ${CLIENT_FIELDS}, ownerUserId, ownerLabel (user name).` },
        { name: 'totalCount', description: 'How many there are in all.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiMcpClients.revoke', {
    routes: [{ method: 'POST', path: '/api/ai/mcp-clients/:id/revoke' }],
    summary: 'Ends the key of any user\'s outside program at once (admins).',
    purpose: 'Use when a program must not connect any more, for example after a leak. It cannot be undone. For admins.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    output: { fields: [{ name: 'success', description: 'True when the key is ended.' }] },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
];
