import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the read side of logs.routes.ts and
 * record-events.routes.ts. Chat only reads: deleting the log, log settings, erasing history, legal
 * holds and device fingerprints are `chat-excluded`, exports are `binary` (nonOperationRoutes.ts).
 * Record events are the history of a record (who changed which field, when); access follows the
 * record: a user reads the history of records they may see, admins read all.
 */

export const LOGS_RECORD_EVENT_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.logs.list', {
    routes: [{ method: 'GET', path: '/api/logs' }],
    summary: 'Searches the server log: requests and function calls, with level, user, time and outcome (admins).',
    purpose: 'Answer "show today\'s errors", "what failed for user Ali", "why did that request fail".',
    lookupFor: 'log entry',
    input: {
      type: 'object',
      properties: {
        level: { type: 'string', description: 'ERROR, WARN, INFO or DEBUG; several comma-separated.', maxLength: 40 },
        actor: { type: 'string', description: 'Username of who made the call.', maxLength: 200 },
        functionName: { type: 'string', description: 'Function or route name.', maxLength: 200 },
        callSuccess: { type: 'string', description: 'true for successful calls, false for failed ones.', enum: ['true', 'false'] },
        requestId: { type: 'string', description: 'One request id.', maxLength: 100 },
        timestampFrom: { type: 'string', description: 'From this time, ISO such as 2026-12-10T00:00:00Z.', maxLength: 40 },
        timestampTo: { type: 'string', description: 'Until this time, ISO.', maxLength: 40 },
        limit: { type: 'integer', description: 'Most rows (default 200).', minimum: 1, maximum: 1000 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.logs.get', {
    routes: [{ method: 'GET', path: '/api/logs/:id' }],
    summary: 'Reads one log entry in full, with its request and error (admins).',
    purpose: 'See the details of one failed call.',
    input: { type: 'object', properties: { id: { type: 'string', description: 'Log entry id (from core.logs.list).', minLength: 1, maxLength: 64 } }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordEvents.list', {
    routes: [{ method: 'GET', path: '/api/record-events' }],
    summary: 'Lists the history of a record, or across records for admins: who created, changed or deleted what, and when.',
    purpose: 'Answer "who changed the status of this item", "what did user X change yesterday".',
    lookupFor: 'record event',
    input: {
      type: 'object',
      properties: {
        subjectKind: { type: 'string', description: 'Kind of record, such as base_users. Give it with subjectId for one record\'s history.', maxLength: 120 },
        subjectId: { type: 'string', description: 'Id of the record.', maxLength: 120 },
        actorUserId: { type: 'integer', description: 'Only changes made by this user (from core.users.list).', minimum: 1 },
        eventKind: {
          type: 'string',
          description: 'Only this kind of event.',
          enum: ['created', 'deleted', 'field.changed', 'status.changed', 'association.added', 'association.removed', 'access.denied', 'config.changed', 'history.erased', 'history.archived', 'agent.event'],
        },
        field: { type: 'string', description: 'Only changes of this field.', maxLength: 120 },
        from: { type: 'string', description: 'From this time, ISO.', maxLength: 40 },
        to: { type: 'string', description: 'Until this time, ISO.', maxLength: 40 },
        limit: { type: 'integer', description: 'Most rows.', minimum: 1, maximum: 1000 },
        offset: { type: 'integer', description: 'Rows to skip.', minimum: 0 },
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Events with their time, actor, kind and changes.' }, { name: 'totalCount', description: 'All matches.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.recordEvents.get', {
    routes: [{ method: 'GET', path: '/api/record-events/:id' }],
    summary: 'Reads one history event in full.',
    purpose: 'See exactly what one change did.',
    input: { type: 'object', properties: { id: { type: 'string', description: 'Event id (from core.recordEvents.list).', minLength: 1, maxLength: 64 } }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
