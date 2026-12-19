import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of feedback.routes.ts. People send feedback tickets;
 * staff work them in the feedback inbox. Page comments are the tickets of one page, shown on the page.
 * The boot policy, access flags, attachments, the read cursor and the AI text helpers of the ticket
 * editor are marked in nonOperationRoutes.ts.
 */

const FEEDBACK_STATUSES = ['NEW', 'UNDER_REVIEW', 'NEEDS_INFO', 'APPROVED', 'SHIPPED', 'ACCEPTED', 'REWORK', 'REJECTED', 'DUPLICATE', 'DEFERRED', 'CLOSED'] as const;
const FEEDBACK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'] as const;

const ticketId = { type: 'integer', description: 'Feedback ticket id.', minimum: 1 } as const;
const body = { type: 'string', description: 'Text of the message.', minLength: 1, maxLength: 8000 } as const;
const status = { type: 'string', description: 'Ticket status.', enum: FEEDBACK_STATUSES } as const;
const priority = { type: 'string', description: 'LOW, NORMAL, HIGH or CRITICAL.', enum: FEEDBACK_PRIORITIES } as const;
const search = { type: 'string', description: 'Words in the title or text.', maxLength: 200 } as const;

const idOnly = { type: 'object', properties: { id: ticketId }, required: ['id'], additionalProperties: false } as const;

export const FEEDBACK_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.feedback.subjects', {
    routes: [{ method: 'GET', path: '/api/feedback/subjects' }],
    summary: 'Lists the subjects a feedback ticket can have (bug, idea, question…).',
    purpose: 'Find the subject id before sending feedback.',
    lookupFor: 'feedback subject',
    input: NO_INPUT,
    output: { fields: [{ name: 'subjects', description: 'Subjects with their id and label.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.send', {
    routes: [{ method: 'POST', path: '/api/feedback' }],
    summary: 'Sends a new feedback ticket as me: a bug, an idea or a question.',
    purpose: 'Report a problem or suggest something to the team.',
    input: {
      type: 'object',
      properties: {
        subjectId: { type: 'string', description: 'Subject id (from core.feedback.subjects).', minLength: 1, maxLength: 64 },
        title: { type: 'string', description: 'Short title.', minLength: 1, maxLength: 200 },
        body: { ...body, description: 'What happened or what is wanted.' },
        priority,
        pageKey: { type: 'string', description: 'The page it is about, when it is about one.', maxLength: 200 },
      },
      required: ['subjectId', 'title', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.feedback.mine', {
    routes: [{ method: 'GET', path: '/api/feedback/mine' }],
    summary: 'Lists the feedback tickets I sent, with their status.',
    purpose: 'Answer "what happened to the bug I reported".',
    lookupFor: 'my feedback ticket',
    input: {
      type: 'object',
      properties: {
        status,
        subjectId: { type: 'string', description: 'Only this subject (from core.feedback.subjects).', maxLength: 64 },
        search,
        page: { type: 'integer', description: 'Page number, from 1.', minimum: 1 },
        pageSize: { type: 'integer', description: 'Rows per page (default 20).', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.mineGet', {
    routes: [{ method: 'GET', path: '/api/feedback/mine/:id' }],
    summary: 'Reads one feedback ticket I sent, with the replies from staff.',
    purpose: 'See what the team answered on my ticket.',
    input: idOnly,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.mineReply', {
    routes: [{ method: 'POST', path: '/api/feedback/mine/:id/messages' }],
    summary: 'Replies on a feedback ticket I sent, for example to answer a question from staff.',
    purpose: 'Give the team the information they asked for.',
    input: { type: 'object', properties: { id: ticketId, body }, required: ['id', 'body'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.feedback.inbox', {
    routes: [{ method: 'GET', path: '/api/feedback/inbox' }],
    summary: 'Lists feedback tickets for staff: assigned to me, my role\'s queue, unassigned, or all.',
    purpose: 'Answer "which bugs are new", "what feedback is waiting for me".',
    lookupFor: 'feedback ticket',
    input: {
      type: 'object',
      properties: {
        bucket: { type: 'string', description: 'ASSIGNED_TO_ME, MY_ROLE_QUEUE, UNASSIGNED or ALL (default).', enum: ['ASSIGNED_TO_ME', 'MY_ROLE_QUEUE', 'UNASSIGNED', 'ALL'] },
        status,
        priority,
        search,
        pageKey: { type: 'string', description: 'Only tickets about this page.', maxLength: 200 },
        limit: { type: 'integer', description: 'Most rows (default 50).', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.get', {
    routes: [{ method: 'GET', path: '/api/feedback/:id' }],
    summary: 'Reads one feedback ticket for staff, with every message and internal note.',
    purpose: 'Look at a ticket before answering or triaging it.',
    input: idOnly,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.reply', {
    routes: [{ method: 'POST', path: '/api/feedback/:id/messages' }],
    summary: 'Answers a feedback ticket as staff, or adds an internal note only staff see.',
    purpose: 'Reply to the person who sent the ticket, or note something for the team.',
    input: {
      type: 'object',
      properties: {
        id: ticketId,
        body,
        kind: { type: 'string', description: 'STAFF (the sender sees it, default) or INTERNAL (staff only; admins).', enum: ['STAFF', 'INTERNAL'] },
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.feedback.claim', {
    routes: [{ method: 'POST', path: '/api/feedback/:id/claim' }],
    summary: 'Takes a feedback ticket: assigns it to me.',
    purpose: 'Pick up a ticket to work on.',
    input: idOnly,
    risk: 'write',
  }),
  coreOperation('core.feedback.assign', {
    routes: [{ method: 'PATCH', path: '/api/feedback/:id/assign' }],
    summary: 'Assigns a feedback ticket to a user or a role (admins).',
    purpose: 'Hand a ticket to the right person or team.',
    input: {
      type: 'object',
      properties: {
        id: ticketId,
        assigneeUserId: { type: 'integer', description: 'The user (from core.users.list). Leave out to assign to a role.', minimum: 1 },
        assigneeRoleName: { type: 'string', description: 'The role name (from core.roles.list). Leave out to assign to a user.', maxLength: 100 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.feedback.setStatus', {
    routes: [{ method: 'PATCH', path: '/api/feedback/:id/status' }],
    summary: 'Moves a feedback ticket to another status, such as approved, rejected or shipped.',
    purpose: 'Triage or close a ticket.',
    input: {
      type: 'object',
      properties: {
        id: ticketId,
        status,
        priority,
        note: { type: 'string', description: 'The reason, posted to the sender. Required for NEEDS_INFO (the question), REJECTED, DUPLICATE, DEFERRED and REWORK.', maxLength: 4000 },
        duplicateOfId: { type: 'string', description: 'For DUPLICATE: id of the original ticket.', maxLength: 20 },
        deferredUntil: { type: 'string', description: 'For DEFERRED: date to look again, ISO.', maxLength: 40 },
      },
      required: ['id', 'status'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.feedback.pageComments', {
    routes: [{ method: 'GET', path: '/api/feedback/page-comments' }],
    summary: 'Lists page comments on one page or across every page the viewer may open.',
    purpose: 'Answer "what do people say about this page" or browse all page comments.',
    input: {
      type: 'object',
      properties: {
        pageKey: { type: 'string', description: 'Only this page; omit for the cross-page hub.', minLength: 1, maxLength: 200 },
        surfaceKey: { type: 'string', description: 'Only one dialog or panel of the page.', maxLength: 200 },
        limit: { type: 'integer', description: 'Most rows (default 30).', minimum: 1, maximum: 100 },
        offset: { type: 'integer', description: 'Skip rows for paging.', minimum: 0, maximum: 10_000 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.pageComment', {
    routes: [{ method: 'GET', path: '/api/feedback/page-comments/:id' }],
    summary: 'Reads one page comment with its replies.',
    purpose: 'See the discussion under a page comment.',
    input: idOnly,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.feedback.pageReply', {
    routes: [{ method: 'POST', path: '/api/feedback/page-comments/:id/replies' }],
    summary: 'Replies under a page comment.',
    purpose: 'Join the discussion on a page comment.',
    input: { type: 'object', properties: { id: ticketId, body }, required: ['id', 'body'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.feedback.vote', {
    routes: [{ method: 'PUT', path: '/api/feedback/page-comments/:id/vote' }, { method: 'DELETE', path: '/api/feedback/page-comments/:id/vote' }],
    summary: 'Adds or takes back my vote on a page comment.',
    purpose: 'Support a suggestion someone made on a page.',
    input: {
      type: 'object',
      properties: { id: ticketId, vote: { type: 'boolean', description: 'true to vote, false to take the vote back.' } },
      required: ['id', 'vote'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: (args, { dispatch }) => dispatch({
      method: args.vote === false ? 'DELETE' : 'PUT',
      path: `/api/feedback/page-comments/${encodeURIComponent(String(args.id))}/vote`,
    }),
  }),
];
