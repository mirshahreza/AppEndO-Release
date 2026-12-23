import { DOCUMENT_CONTENT_MAX_CHARS, DOCUMENT_FORMATS } from '../../shared/api/contracts/documents/types';
import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/** #203 — description contract of documents.routes.ts. */

const id = { type: 'string', description: 'Id of the document, from the list or a search.' } as const;
const FIELDS = 'id, title, fileName, mimeType, sizeBytes, scope (personal, or organization), isCut (its end was too long to keep), canDelete, createdAt, url (to download it)';

export const DOCUMENTS_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.documents.list', {
    routes: [{ method: 'GET', path: '/api/documents' }],
    summary: 'Lists the documents the current user may read: their own and the organization\'s.',
    purpose: 'Answer "which documents do I have?". To find what a document says, search instead.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: `Newest first: ${FIELDS}.` }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.documents.search', {
    routes: [{ method: 'GET', path: '/api/documents/search' }],
    summary: 'Searches inside the text of the user\'s and the organization\'s documents and returns the parts that fit.',
    purpose: 'Use for questions about rules, contracts, guides and files people keep here. Answer only from the excerpts or the text you read, and name the document with its link. When nothing fits, say so.',
    input: {
      type: 'object',
      properties: { query: { type: 'string', description: 'The words to look for, in the language of the documents; the main words rather than a whole sentence.', maxLength: 500 } },
      required: ['query'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Best first: id, title, scope, url, excerpt, part (the part of the document the excerpt is from).' }, { name: 'totalCount', description: 'How many parts were found, at most 8.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.documents.get', {
    routes: [{ method: 'GET', path: '/api/documents/:id' }],
    summary: 'Reads the text of one document, one part at a time.',
    purpose: 'Use after a search when the excerpt is not enough, or to summarize a document. A long one has several parts.',
    input: {
      type: 'object',
      properties: { id, part: { type: 'integer', description: 'Which part, from 1; the first when left out.', minimum: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: `The document: ${FIELDS}; and part, parts (how many there are) and text.` }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.documents.create', {
    routes: [{ method: 'POST', path: '/api/documents' }],
    summary: 'Makes a Word, Excel or PDF file from text and keeps it in the current user\'s own documents.',
    purpose: 'Use when the user wants a report, letter or table as a file. Afterwards give them the url as a Markdown link. For numbers, read the data first and never make values up.',
    input: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: [...DOCUMENT_FORMATS], description: 'docx for Word, xlsx for Excel, pdf for PDF.' },
        title: { type: 'string', description: 'Title of the document, also its file name, in the user\'s language.', maxLength: 200 },
        content: { type: 'string', description: 'The text in simple Markdown: # headings, paragraphs, - or 1. lists, | tables | and **bold**. For xlsx only the tables count: each becomes a sheet named after the heading above it.', maxLength: DOCUMENT_CONTENT_MAX_CHARS },
      },
      required: ['format', 'title', 'content'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: `The new document: ${FIELDS}.` }] },
    risk: 'write',
  }),
  coreOperation('core.documents.delete', {
    routes: [{ method: 'DELETE', path: '/api/documents/:id' }],
    summary: 'Deletes a document with its file.',
    purpose: 'Use when the user no longer wants one of their own documents. Documents of the organization are deleted only by an administrator. It cannot be undone.',
    input: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
  }),
];
