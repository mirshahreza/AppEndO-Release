import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #31 decision 16 — description contract of verified-queries.routes.ts: the verified-query library
 * (admins and developers). The assistant finds verified queries with its own `find_verified_queries`
 * tool; these operations list, save, edit and delete them.
 */

const id = { type: 'integer', description: 'Verified query id.', minimum: 1 } as const;
const questionText = { type: 'string', description: 'The question exactly as the user asked it, in their language.', minLength: 1, maxLength: 2000 } as const;
const alternateQuestions = {
  type: 'array',
  description: 'Other ways people ask the same question (any language), so they find it too.',
  items: { type: 'string' },
} as const;
const note = { type: 'string', description: 'Remark for the people who manage the library, for example what was checked.', maxLength: 2000 } as const;

export const VERIFIED_QUERY_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.verifiedQueries.list', {
    routes: [{ method: 'GET', path: '/api/verified-queries' }],
    summary: 'Lists the verified queries: questions saved with the operation or read-only SQL that answered them correctly.',
    purpose: 'See or review the verified-query library. To answer a data question, use the find_verified_queries tool instead.',
    input: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Words of the question, or an operation id or SQL text to look for.', maxLength: 200 },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items', description: 'Verified queries, newest first: id, question (text and culture), alternateQuestions, answer (kind operation with its saved operation reference, or kind sql with dataSourceId and sql), edgeModelIds, verifiedBy, verifiedByName, verifiedAt, note.' },
        { name: 'totalCount', description: 'How many verified queries were returned.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.verifiedQueries.save', {
    routes: [{ method: 'POST', path: '/api/verified-queries' }],
    summary: 'Saves a question that was just answered correctly as a verified query, with the read operation or read-only SQL that answered it.',
    purpose: 'Use when the user confirms an answer to a data question is right and asks to keep it ("save this as a verified query"), so the same question is answered the same way next time. Send the question and the last successful run_operation (a read operation and its arguments) or, for admins and developers, the query_readonly call (data source and SQL) of that answer.',
    input: {
      type: 'object',
      properties: {
        questionText,
        culture: { type: 'string', description: 'Culture id of the question: ir for Persian, us for English, iq for Arabic. Guessed from the text when left out.', maxLength: 32 },
        alternateQuestions,
        answerKind: { type: 'string', description: 'operation for a catalog operation (run_operation), sql for read-only SQL (query_readonly; admins and developers only).', enum: ['operation', 'sql'] },
        operationId: { type: 'string', description: 'With answerKind operation: id of the read operation that answered, as passed to run_operation.', maxLength: 200 },
        operationArguments: { type: 'object', description: 'With answerKind operation: the arguments passed to run_operation, as a JSON object.' },
        dataSourceId: { type: 'string', description: 'With answerKind sql: the data source id passed to query_readonly.', maxLength: 200 },
        sql: { type: 'string', description: 'With answerKind sql: the read-only SQL passed to query_readonly.', maxLength: 20000 },
        edgeModelIds: { type: 'array', description: 'Ids of the Edge models the question is about, when known.', items: { type: 'string' } },
        note,
      },
      required: ['questionText', 'answerKind'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: 'The saved verified query with its id.' }] },
    risk: 'write',
  }),
  coreOperation('core.verifiedQueries.update', {
    routes: [{ method: 'PATCH', path: '/api/verified-queries/:id' }],
    summary: 'Edits the question, the alternate questions or the note of a verified query.',
    purpose: 'Reword a verified question or add other ways to ask it. The answer is not edited: save the question again with the new answer and delete the old one.',
    input: {
      type: 'object',
      properties: { id, questionText, alternateQuestions, note },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.verifiedQueries.delete', {
    routes: [{ method: 'DELETE', path: '/api/verified-queries/:id' }],
    summary: 'Deletes a verified query, so the assistant no longer reuses its answer.',
    purpose: 'Remove a verified query that is wrong or no longer needed.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
  }),
];
