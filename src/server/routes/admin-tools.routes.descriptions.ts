import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of user-message-dispatches.routes.ts,
 * admin-user-message-dispatches.routes.ts, retention.routes.ts (dry run and destinations; running
 * retention deletes or archives history and is `chat-excluded`) and db-enrichment.routes.ts (the AI
 * knowledge base about a database: runs, documentation, and the questions it asks admins).
 */

const dataSourceId = { type: 'string', description: 'Data source id (from core.dataSources.list).', minLength: 1, maxLength: 200 } as const;
const questionId = { type: 'integer', description: 'Question id (from core.dbEnrichment.questions).', minimum: 1 } as const;
const dispatchFilters = {
  channel: { type: 'string', description: 'Only this channel kind (EMAIL, IN_APP, PUSH, HTTP) or one channel as <KIND>:<key>, such as EMAIL:platform.', maxLength: 40 },
  deliveryStatus: { type: 'string', description: 'Only this delivery state, such as SENT or FAILED.', maxLength: 40 },
  eventType: { type: 'string', description: 'Only this kind of message.', maxLength: 120 },
} as const;

export const ADMIN_TOOL_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.messageDispatches.mine', {
    routes: [{ method: 'GET', path: '/api/user-message-dispatches' }],
    summary: 'Lists the messages the platform sent me (email and in-app), with their delivery state.',
    purpose: 'Answer "did I get the password email".',
    input: {
      type: 'object',
      properties: {
        ...dispatchFilters,
        skip: { type: 'integer', description: 'Rows to skip.', minimum: 0 },
        take: { type: 'integer', description: 'Rows to return (default 20).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messageDispatches.get', {
    routes: [{ method: 'GET', path: '/api/user-message-dispatches/:dispatchId' }],
    summary: 'Reads one message the platform sent me.',
    purpose: 'See what exactly was sent.',
    input: { type: 'object', properties: { dispatchId: { type: 'integer', description: 'Message id (from core.messageDispatches.mine).', minimum: 1 } }, required: ['dispatchId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messageDispatches.send', {
    routes: [{ method: 'POST', path: '/api/user-message-dispatches/send' }],
    summary: 'Sends a one-way message to a user on one or more channels at once: in-app, email, push, or an HTTP channel such as SMS (admins).',
    purpose: 'Tell a specific user something ("text Ali that his order is ready", "email and notify Sara") instead of starting a chat thread. Check core.messageDispatches.channels first for the channels that can reach the user.',
    input: {
      type: 'object',
      properties: {
        userId: { type: 'integer', description: 'Recipient user id (from core.users.list).', minimum: 1 },
        title: { type: 'string', description: 'Notification title.', minLength: 1, maxLength: 200 },
        body: { type: 'string', description: 'Notification body.', minLength: 1, maxLength: 4000 },
        href: { type: 'string', description: 'Optional deep link.', maxLength: 500 },
        channels: {
          type: 'array',
          description: 'Channels to send on, as <KIND>:<key> from core.messageDispatches.channels (channels[].channel), such as IN_APP:platform, EMAIL:platform or HTTP:k3h9x0pa (an HTTP channel such as SMS). Default IN_APP:platform only. Every channel is checked first; a channel that is off or cannot reach the user fails the whole request and nothing is sent.',
          items: { type: 'string' },
        },
      },
      required: ['userId', 'title', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.messageDispatches.channels', {
    routes: [{ method: 'GET', path: '/api/user-message-dispatches/channels' }],
    summary: 'Lists the channels a message to a user can go out on, by name (in-app, email channels, push apps, and HTTP channels such as SMS), and which of them can reach that user (admins).',
    purpose: 'Answer "can I text this user", "which channels can reach Ali" before sending with core.messageDispatches.send.',
    input: {
      type: 'object',
      properties: { recipientUserId: { type: 'integer', description: 'The recipient (from core.users.list). Left out: only whether each channel is set up.', minimum: 1 } },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'channels[].channel', description: 'Channel to send on, as <KIND>:<key>, such as EMAIL:platform or HTTP:k3h9x0pa.' },
        { name: 'channels[].kind', description: 'IN_APP, EMAIL, PUSH or HTTP.' },
        { name: 'channels[].name', description: 'The name the admin gave the channel, such as "Main SMS" or "Support mailbox".' },
        { name: 'channels[].available', description: 'Whether the channel can reach this recipient now.' },
        { name: 'channels[].reason', description: 'Why not: RECIPIENT_NO_MOBILE, RECIPIENT_NO_EMAIL, SMTP_NOT_CONFIGURED or PUSH_NOT_CONFIGURED.' },
        { name: 'recipient.username', description: 'Username of the recipient (only with recipientUserId).' },
        { name: 'recipient.email', description: 'Email address the EMAIL channel and email HTTP channels use; empty when none.' },
        { name: 'recipient.mobile', description: 'Mobile number that push and mobile HTTP channels (SMS) use; empty when none.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.messageDispatches.all', {
    routes: [{ method: 'GET', path: '/api/admin/user-message-dispatches' }],
    summary: 'Lists the messages the platform sent to anyone, with their delivery state (admins).',
    purpose: 'Answer "was the email to Ali delivered", "which emails failed today".',
    input: {
      type: 'object',
      properties: {
        ...dispatchFilters,
        userId: { type: 'integer', description: 'Only messages to this user (from core.users.list).', minimum: 1 },
        createdFrom: { type: 'string', description: 'From this time, ISO.', maxLength: 40 },
        createdTo: { type: 'string', description: 'Until this time, ISO.', maxLength: 40 },
        page: { type: 'integer', description: 'Page number, from 0.', minimum: 0 },
        pageSize: { type: 'integer', description: 'Rows per page (default 25).', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.retention.destinations', {
    routes: [{ method: 'GET', path: '/api/retention/destinations' }],
    summary: 'Lists where old logs and history are archived before removal (admins).',
    purpose: 'Answer "where do old logs go".',
    input: { type: 'object', properties: {}, additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.retention.dryRun', {
    routes: [{ method: 'POST', path: '/api/retention/dry-run' }],
    summary: 'Counts what the retention rules would archive or remove now, without changing anything (admins).',
    purpose: 'Answer "how much old log data would be cleaned up".',
    input: {
      type: 'object',
      properties: { scope: { type: 'string', description: 'logs, recordEvents, or all.', enum: ['logs', 'recordEvents', 'all'] } },
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.runs', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/runs' }],
    summary: 'Lists the AI enrichment runs of a database: when they ran and how they ended (admins).',
    purpose: 'Answer "when was the database last documented".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Enrichment runs, newest first: id, status, started and finished time, tables processed and error.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.start', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/runs' }],
    summary: 'Starts an AI enrichment run, using the AI provider, that documents a database\'s tables and columns (admins).',
    purpose: 'Build or refresh the knowledge base about a database.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        scope: { type: 'string', description: 'FULL (every table, default) or TABLES (only the tables named).', enum: ['FULL', 'TABLES'] },
        tables: { type: 'array', description: 'Tables to document when scope is TABLES.', items: { type: 'string' } },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.metrics', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/metrics' }],
    summary: 'Reads how much of a database the knowledge base covers (admins).',
    purpose: 'Answer "how well is this database documented".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'metrics', description: 'Coverage of the database: tables total and enriched, coverage, overall confidence, open questions, resolved and ambiguous columns.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.documentation', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/documentation' }],
    summary: 'Reads the documentation the knowledge base built for a database (admins).',
    purpose: 'Answer "what is the orders table for".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'documentation', description: 'Per table and view: purpose, column meanings, relations and confidence.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.questions', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/questions' }],
    summary: 'Lists the questions the knowledge base asked admins about a database (admins).',
    purpose: 'Answer "what does the AI need us to explain about our data".',
    lookupFor: 'enrichment question',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        status: { type: 'string', description: 'open, answered, dismissed, or all.', enum: ['open', 'answered', 'dismissed', 'all'] },
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Questions: id, table or column, question text, status, answer and when it was asked.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.answer', {
    routes: [{ method: 'PATCH', path: '/api/db-enrichment/questions/:id' }],
    summary: 'Answers a question of the knowledge base (admins).',
    purpose: 'Teach the knowledge base what a table or column means.',
    input: { type: 'object', properties: { id: questionId, answer: { type: 'string', description: 'The answer.', minLength: 1, maxLength: 8000 } }, required: ['id', 'answer'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.draftAnswer', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/questions/:id/draft' }],
    summary: 'Drafts an answer to a question of the knowledge base with the AI provider, without saving it (admins).',
    purpose: 'Suggest what a table or column means before an admin answers.',
    input: {
      type: 'object',
      properties: {
        id: questionId,
        modelId: { type: 'string', description: 'Chat model to use; the default model when omitted.', minLength: 1, maxLength: 200 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'draft', description: 'The suggested answer text.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.dismiss', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/questions/:id/dismiss' }],
    summary: 'Dismisses a question of the knowledge base without answering (admins).',
    purpose: 'Clear a question that does not matter.',
    input: { type: 'object', properties: { id: questionId }, required: ['id'], additionalProperties: false },
    risk: 'write',
    tags: ['idempotent'],
  }),
];
