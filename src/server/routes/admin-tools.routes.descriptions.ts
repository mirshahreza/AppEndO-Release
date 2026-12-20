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
    output: { fields: [{ name: 'items', description: 'Enrichment runs, newest first: id, status (a paused run stopped at a limit and can be resumed), started and finished time, objects processed, error, limits, the limit that paused it, the run it resumes or that resumed it, and model use per model (calls, input and output tokens, cost).' }] },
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
        mode: { type: 'string', description: 'incremental (default: only new or changed items) or full (describe the AI\'s own earlier answers again).', enum: ['incremental', 'full'] },
        tables: { type: 'array', description: 'Tables to document when scope is TABLES.', items: { type: 'string' } },
        modelId: { type: 'string', description: 'One chat model for the whole run; must be allowed in the DB Enrichment settings. When omitted the run routes between the allowed models, cheapest first, and sends an answer that fails a check to the next one; with no usable model the run still reads the structure and profiles the data.', minLength: 1, maxLength: 200 },
        limits: {
          type: 'object',
          description: 'Limits of this run; reaching one pauses the run, which can then be resumed. Fields: maxTokens (most input plus output tokens), maxCost (most cost, in the currency of the models\' prices in Settings) and maxMinutes (most minutes); each null means no limit. Omitted: the data source\'s default limits.',
        },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.estimate', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/estimate' }],
    summary: 'Estimates what an AI enrichment run of a database would cost and how long it would take, without starting it (admins).',
    purpose: 'Answer "how much would documenting this database cost".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        scope: { type: 'string', description: 'FULL (every table, default) or TABLES (only the tables named).', enum: ['FULL', 'TABLES'] },
        mode: { type: 'string', description: 'incremental (default: only new or changed items) or full (describe the AI\'s own earlier answers again).', enum: ['incremental', 'full'] },
        tables: { type: 'string', description: 'Tables to count when scope is TABLES, separated by commas.', maxLength: 20000 },
        modelId: { type: 'string', description: 'One chat model for the whole run; omitted: routing between the allowed models, cheapest first.', minLength: 1, maxLength: 200 },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'estimate', description: 'Objects, tables, definitions and columns to describe; model calls; input and output tokens; the first model and the dearest one an upgrade may use; cost on the first model and the upper bound on the dearest (null without a price in Settings) and currency; seconds; whether the figures come from earlier runs or the settings; and whether the database was harvested yet.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.resume', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/runs/:id/resume' }],
    summary: 'Resumes a paused AI enrichment run: a new run continues with the objects the paused one had not finished (admins).',
    purpose: 'Continue documenting a database after a run stopped at its token, cost or time limit.',
    input: {
      type: 'object',
      properties: { id: { type: 'integer', description: 'Id of the paused run (from the run list).', minimum: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [
      { name: 'runId', description: 'Id of the new run.' },
      { name: 'jobId', description: 'Id of its background job.' },
    ] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.stop', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/runs/:id/stop' }],
    summary: 'Stops an AI enrichment that is queued or in progress; what it already documented is kept (admins).',
    purpose: 'Halt documenting a database before it finishes, for example when it was started by mistake.',
    input: {
      type: 'object',
      properties: { id: { type: 'integer', description: 'Id of the enrichment in progress (from the enrichment list).', minimum: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [
      { name: 'status', description: 'cancelled when it stopped at once (it had not started), stopping when it halts at its next table or step.' },
    ] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.metrics', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/metrics' }],
    summary: 'Reads how much of a database the knowledge base covers (admins).',
    purpose: 'Answer "how well is this database documented".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'metrics', description: 'Readiness (empty, draft, usable, complete), coverage (share of objects, columns and parameters described), importance-weighted confidence, share verified by people, counts per object type, open and blocking questions, and the last run with its resource status.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.documentation', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/documentation' }],
    summary: 'Reads the documentation the knowledge base built for a database (admins).',
    purpose: 'Answer "what is the orders table for".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'documentation', description: 'Metrics, then per table, view, procedure, function and trigger: purpose, columns or parameters with meanings, relations, dependencies, definition and confidence; and the questions.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.export', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/export' }],
    summary: 'Downloads the documentation of a database as a Word file, a Markdown zip or one HTML page, in English, Persian or Arabic (admins).',
    purpose: 'Answer "give me the documentation of this database as Word" or "export the database docs in Persian".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        format: { type: 'string', description: 'word (.docx with cover, contents, domains, tables, procedure catalog, glossary and open questions), markdown (zip: one file per domain with a Mermaid diagram) or html (one searchable page).', enum: ['word', 'markdown', 'html'] },
        language: { type: 'string', description: 'Language of the texts: en, fa or ar. Omitted, the knowledge language. Another language uses the translations gathered so far; the rest stays in the knowledge language.', enum: ['en', 'fa', 'ar'] },
      },
      required: ['dataSourceId', 'format'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'file', description: 'The file itself, with its name in Content-Disposition.' },
        { name: 'X-Untranslated-Count', description: 'Header: how many texts are not translated into the language yet.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.translationStatus', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/export/translation' }],
    summary: 'Tells how much of the documentation of a database is translated into a language already (admins).',
    purpose: 'Answer "is the documentation translated into Persian yet" or "how much is left to translate".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        language: { type: 'string', description: 'The language to check: en, fa or ar.', enum: ['en', 'fa', 'ar'] },
      },
      required: ['dataSourceId', 'language'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'status', description: 'The knowledge language, how many distinct texts the documentation has, how many are translated, and how many characters are left.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.translate', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/export/translate' }],
    summary: 'Starts a background job that translates the texts of a database documentation into another language for the exports; names of tables, columns and code are not translated (admins).',
    purpose: 'Answer "translate the documentation into Persian" or "prepare the Arabic version of the docs".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        language: { type: 'string', description: 'The language to translate into: en, fa or ar.', enum: ['en', 'fa', 'ar'] },
        modelId: { type: 'string', description: 'One chat model for the translation; omitted, routing between the allowed models.', minLength: 1, maxLength: 200 },
      },
      required: ['dataSourceId', 'language'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'runId', description: 'Id of the translation, to follow its progress.' },
        { name: 'jobId', description: 'The background job.' },
      ],
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.objects', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/objects' }],
    summary: 'Lists the objects the knowledge base holds for a database: tables, views, procedures, functions and triggers (admins).',
    purpose: 'Answer "which tables are not documented yet" or "what are the most important tables".',
    lookupFor: 'database object',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'items', description: 'Objects, most important first: type, name, purpose, confidence, status, importance, approximate rows, and how many of its columns or parameters are described.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.object', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/objects/detail' }],
    summary: 'Reads everything the knowledge base holds about one table, view, procedure, function or trigger (admins).',
    purpose: 'Answer "what is the orders table for and what do its columns mean".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'Object type.', enum: ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'] },
        objectName: { type: 'string', description: 'Object name (from core.dbEnrichment.objects).', minLength: 1, maxLength: 256 },
      },
      required: ['dataSourceId', 'objectType', 'objectName'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: 'Purpose, confidence, status, importance, rows, definition, what the definition reads and writes (with rules, filters and an example), dependencies, columns (type, meaning, value glossary, statistics), parameters and relations (declared or inferred), each with the evidence it rests on.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.editItem', {
    routes: [{ method: 'PATCH', path: '/api/db-enrichment/items' }],
    summary: 'Writes or confirms the description of one table, view, procedure, function or trigger, or of one of its columns, parameters or relations, in the knowledge base only, never in the database itself (admins).',
    purpose: 'Answer "the status column of orders means the shipping state", "this description of the customers table is right, confirm it".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'Object type.', enum: ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'] },
        objectName: { type: 'string', description: 'Object name (from core.dbEnrichment.objects).', minLength: 1, maxLength: 512 },
        itemKind: { type: 'string', description: 'OBJECT for the object itself, or COLUMN, PARAMETER or RELATION for one of its parts.', enum: ['OBJECT', 'COLUMN', 'PARAMETER', 'RELATION'] },
        itemName: { type: 'string', description: 'Column or parameter name, or the relation name as fromColumn->toTable.toColumn; empty for the object itself.', maxLength: 1024 },
        action: { type: 'string', description: 'describe (save the description given; later runs keep it) or verify (confirm the engine\'s current description as it is).', enum: ['describe', 'verify'] },
        description: { type: 'string', description: 'The new description, in the knowledge language of the settings; required for describe.', maxLength: 4000 },
      },
      required: ['dataSourceId', 'objectType', 'objectName', 'itemKind', 'action'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: 'Everything known about the object after the change, as core.dbEnrichment.object returns it.' }] },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.rerunObject', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/objects/rerun' }],
    summary: 'Starts an AI enrichment run that describes one table, view, procedure, function or trigger again, keeping descriptions people wrote or confirmed (admins).',
    purpose: 'Answer "describe the orders table again" after its structure or the settings changed.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'Object type.', enum: ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'] },
        objectName: { type: 'string', description: 'Object name (from core.dbEnrichment.objects).', minLength: 1, maxLength: 512 },
        modelId: { type: 'string', description: 'One chat model for the run; must be allowed in the DB Enrichment settings. Omitted: routing between the allowed models, cheapest first.', minLength: 1, maxLength: 200 },
      },
      required: ['dataSourceId', 'objectType', 'objectName'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'runId', description: 'The new run, listed by core.dbEnrichment.runs.' }, { name: 'jobId', description: 'The background job that runs it.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.reviewQueue', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/review' }],
    summary: 'Lists the open questions of a database knowledge base for review, the most important and least certain first, with similar questions grouped (admins).',
    purpose: 'Answer "what should I review next", "which columns does the engine not understand" or "how many questions are open".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'openQuestions', description: 'How many questions are open.' },
        { name: 'groups', description: 'Groups of similar questions (same column name and kind), highest priority first; each member has its object, column, question, the engine\'s draft, candidates, priority (importance × uncertainty) and the best way to answer it (confirm, choice or text).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.review', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/review' }],
    summary: 'Answers, confirms, retries with a hint, puts out of scope or dismisses one or more knowledge base questions at once (admins).',
    purpose: 'Answer "the status column means the order state everywhere", "the engine\'s guess is right", "try again: it holds ISO country codes" or "ignore these backup tables".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        questionIds: { type: 'array', description: 'The questions (ids from core.dbEnrichment.reviewQueue).', items: { type: 'integer', minimum: 1 }, minItems: 1, maxItems: 500 },
        action: {
          type: 'string',
          description: 'answer: the answer text is the meaning of every question; confirm: each engine draft is right; retry: describe again with the hint; out-of-scope: their objects are not described (an exact pattern is added to the settings); dismiss: close without an answer.',
          enum: ['answer', 'confirm', 'retry', 'out-of-scope', 'dismiss'],
        },
        answer: { type: 'string', description: 'The meaning, for action answer.', maxLength: 4000 },
        hint: { type: 'string', description: 'What the engine should know, for action retry.', maxLength: 1000 },
        modelId: { type: 'string', description: 'For action retry: one chat model for the run; omitted, routing between the allowed models.', minLength: 1, maxLength: 200 },
      },
      required: ['dataSourceId', 'questionIds', 'action'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'done', description: 'Questions this action settled.' },
        { name: 'skipped', description: 'Questions left alone, each with a reason (not-found, not-open, other-data-source, no-draft).' },
        { name: 'propagated', description: 'Columns of views and routines built on the answered objects that the answers also described.' },
        { name: 'runId', description: 'For retry: the run that describes them again.' },
      ],
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.domains', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/domains' }],
    summary: 'Lists the business domains of a database knowledge base, each with its name, description and the tables, views and routines in it (admins).',
    purpose: 'Answer "what areas does this database cover", "which tables belong to billing" or "where is the orders part of the database".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'domains', description: 'Each domain: id, key, name, description, members (object type, name and why it is there: prefix, graph, model or human), cohesion (share of its links that stay inside), confidence and status (inferred, verified, human, dismissed).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.editDomain', {
    routes: [{ method: 'PATCH', path: '/api/db-enrichment/domains' }],
    summary: 'Renames, describes, confirms or removes a business domain of a database knowledge base (admins).',
    purpose: 'Answer "call the order domain Sales", "the customer domain is right" or "this domain makes no sense, drop it".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        id: { type: 'integer', description: 'The domain (id from core.dbEnrichment.domains).', minimum: 1 },
        name: { type: 'string', description: 'New name; the domain then keeps a person\'s name and description through later runs.', minLength: 1, maxLength: 200 },
        description: { type: 'string', description: 'New description.', maxLength: 4000 },
        status: { type: 'string', description: 'verified: the domain is right; dismissed: remove it, its objects are placed again by the next run.', enum: ['verified', 'dismissed'] },
      },
      required: ['dataSourceId', 'id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'domain', description: 'The domain as saved.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.moveToDomain', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/domains/move' }],
    summary: 'Puts a table, view or routine of a database knowledge base in another business domain, or in a new one, where it stays through later runs (admins).',
    purpose: 'Answer "the shipments table belongs to orders" or "put the settings tables in an Administration domain".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'Kind of object.', enum: ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'] },
        objectName: { type: 'string', description: 'The object name as the knowledge base lists it.', minLength: 1 },
        domainKey: { type: 'string', description: 'Key of the domain to move it to; a new key creates a domain named after it.', minLength: 1, maxLength: 120 },
      },
      required: ['dataSourceId', 'objectType', 'objectName', 'domainKey'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'domain', description: 'The domain the object is now in.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.querySuggestions', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/query-suggestions' }],
    summary: 'Lists verified-query suggestions of a database: questions a model wrote for the most frequent queries in the database\'s own query log, waiting for an admin to approve, edit or reject them (admins).',
    purpose: 'Answer "which questions did the query log suggest", "what are the most frequent queries of this database" or "show the suggestions I rejected".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        status: { type: 'string', description: 'Which suggestions; pending (waiting for review) when omitted.', enum: ['pending', 'approved', 'rejected'] },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'suggestions', description: 'Each suggestion: id, the question, the query shape from the log (? marks a value the log did not keep), how often it was executed, status and the verified query an approval saved.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.approveQuerySuggestion', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/query-suggestions/approve' }],
    summary: 'Approves a verified-query suggestion of a database, with the question and SQL as the admin left them, and saves it as a verified query the SQL Console uses as an example (admins).',
    purpose: 'Answer "approve the suggestion about orders per customer" or "save that suggested query with customer id 42 as verified".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        id: { type: 'integer', description: 'The suggestion (id from core.dbEnrichment.querySuggestions).', minimum: 1 },
        questionText: { type: 'string', description: 'The question to save, as written or edited.', minLength: 1, maxLength: 2000 },
        sql: { type: 'string', description: 'Read-only SQL that answers it; every ? of the shape replaced by a value.', minLength: 1, maxLength: 20000 },
      },
      required: ['dataSourceId', 'id', 'questionText', 'sql'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'verifiedQueryId', description: 'The verified query that was saved.' }, { name: 'suggestion', description: 'The suggestion, now approved.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.rejectQuerySuggestion', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/query-suggestions/reject' }],
    summary: 'Rejects a verified-query suggestion of a database, so the same query shape is not suggested again (admins).',
    purpose: 'Answer "reject that suggestion" or "this suggested question is wrong, drop it".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        id: { type: 'integer', description: 'The suggestion (id from core.dbEnrichment.querySuggestions).', minimum: 1 },
      },
      required: ['dataSourceId', 'id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'success', description: 'True once the suggestion is rejected.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.glossary', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/glossary' }],
    summary: 'Lists the glossary of a database knowledge base: business terms with their meaning, other words for them and the tables and columns where they live (admins).',
    purpose: 'Answer "what does SKU mean in this database", "which column holds the invoice amount" or "what words does this business use".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'terms', description: 'Each term: id, term, definition, synonyms (abbreviations in names included), domain keys, refs (object and column), confidence and status (inferred, verified, human, dismissed).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.editTerm', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/glossary' }],
    summary: 'Adds, rewrites, confirms or removes a glossary term of a database knowledge base (admins).',
    purpose: 'Answer "add SKU: stock keeping unit", "an order is a confirmed purchase, not a cart" or "drop the term draft from the glossary".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        id: { type: 'integer', description: 'The term to change (id from core.dbEnrichment.glossary); omitted, a new term is added.', minimum: 1 },
        term: { type: 'string', description: 'The word; required for a new term.', minLength: 1, maxLength: 200 },
        definition: { type: 'string', description: 'What it means in this business; required for a new term.', minLength: 1, maxLength: 4000 },
        synonyms: { type: 'array', description: 'Other words and abbreviations for it.', items: { type: 'string' } },
        status: { type: 'string', description: 'verified: the term is right; dismissed: remove it, the engine does not bring it back.', enum: ['verified', 'dismissed'] },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'term', description: 'The term as saved.' }] },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.organize', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/organize' }],
    summary: 'Starts a run that groups the objects of a database knowledge base into business domains and gathers its glossary again, without describing anything (admins).',
    purpose: 'Answer "group this database by business area again" or "rebuild the glossary".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        modelId: { type: 'string', description: 'One chat model for the run; omitted, routing between the allowed models.', minLength: 1, maxLength: 200 },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'runId', description: 'The run that groups and gathers.' },
        { name: 'jobId', description: 'The background job of the run.' },
      ],
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.indexStatus', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/index' }],
    summary: 'Reads the state of the search index of a database knowledge base: the local embedding model and whether it is downloaded, how many tables, columns and glossary terms are indexed and when it last changed (admins).',
    purpose: 'Answer "is the knowledge search index ready", "has the embedding model been downloaded" or "how many columns are indexed".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'status', description: 'enabled, modelId, model (state missing/downloading/ready/error, download percent, error), documents indexed with that model, staleDocuments from another model, updatedAt.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.rebuildIndex', {
    routes: [{ method: 'POST', path: '/api/db-enrichment/index' }],
    summary: 'Starts a background job that brings the search index of a database knowledge base up to date: new or changed texts are embedded with the local model, texts that are gone are removed (admins).',
    purpose: 'Answer "update the knowledge search index" or "re-index this database after changing the embedding model".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'runId', description: 'Id of the indexing, to follow its progress.' },
        { name: 'jobId', description: 'The background job.' },
      ],
    },
    risk: 'write',
  }),
  coreOperation('core.dbEnrichment.search', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/search' }],
    summary: 'Searches the knowledge of a database by words and meaning together and returns the tables, columns and glossary terms a question is about, in English, Persian or Arabic (admins).',
    purpose: 'Answer "which table holds customer invoices", "where is the delivery date stored" or "find columns about discounts".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        q: { type: 'string', description: 'The question or words to look for.', minLength: 1, maxLength: 500 },
        limit: { type: 'integer', description: 'Most hits; omitted, the settings decide.', minimum: 1, maximum: 200 },
        kinds: { type: 'string', description: 'Comma-separated kinds to keep: object, column, term; omitted, all.' },
      },
      required: ['dataSourceId', 'q'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'mode', description: 'hybrid: words and meaning; lexical: the model was not available, words only.' },
        { name: 'hits', description: 'Each hit: kind, objectType, objectName, columnName, term, the indexed text, score (0-1), its word part (lexical) and its meaning part (semantic cosine).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.settings', {
    routes: [{ method: 'GET', path: '/api/db-enrichment/settings' }],
    summary: 'Reads the DB Enrichment settings of a database: knowledge language, allowed models, sending row data, profiling, inferred relations, read-only probe queries, describing procedures and functions, out-of-scope patterns and thresholds (admins).',
    purpose: 'Answer "which models may document this database", "is row data sent to the model" or "may it run probe queries on this database".',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: { fields: [{ name: 'settings', description: 'The settings, with defaults filled in for anything never saved.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dbEnrichment.saveSettings', {
    routes: [{ method: 'PUT', path: '/api/db-enrichment/settings' }],
    summary: 'Saves the DB Enrichment settings of a database (admins).',
    purpose: 'Limit the models used, stop sending row data to models, turn read-only probe queries or relation inference off, or change profiling and thresholds.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        settings: { type: 'object', description: 'The complete settings object, as core.dbEnrichment.settings returns it, with the changes applied.' },
      },
      required: ['dataSourceId', 'settings'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'settings', description: 'The saved settings.' }] },
    risk: 'write',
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
    summary: 'Answers a question of the knowledge base; the answer also describes the same column of the views and routines built on it (admins).',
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
