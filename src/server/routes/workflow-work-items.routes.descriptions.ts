import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the work item routes (workflow-work-items.routes.ts,
 * work-item-saved-filters.routes.ts, work-item-delegation-rules.routes.ts). A work item is a task a
 * workflow gives a person or a role ("approve this leave request"). Acting on one is `write`;
 * reassigning someone else's is `sensitive` (admins only).
 *
 * Completing takes the outcome the workflow defines for that step (for example APPROVED or
 * REJECTED); `core.workItems.get` shows the allowed outcomes, so there is one complete operation,
 * not one per outcome (spec Q2).
 */

const workItemId = { type: 'integer', description: 'Work item id (from core.workItems.inbox).', minimum: 1 } as const;

const assignee = {
  userId: { type: 'integer', description: 'Give it to this user (from core.users.list). Use either userId or roleName.', minimum: 1 },
  roleName: { type: 'string', description: 'Give it to everyone in this role (from core.roles.list). Use either userId or roleName.', maxLength: 100 },
  reasonCode: { type: 'string', description: 'Short reason, kept in the history.', maxLength: 200 },
} as const;

const toAssignment = (args: Record<string, unknown>) => (
  args.userId !== undefined
    ? { strategy: 'USER', userId: Number(args.userId) }
    : { strategy: 'ROLE', roleId: String(args.roleName ?? '') }
);

const assign = (action: 'forward' | 'reassign'): OperationDefinition['run'] => async (args, { dispatch }) => {
  if ((args.userId === undefined) === (args.roleName === undefined)) {
    return { statusCode: 400, body: { error: 'Give exactly one of userId or roleName.' } };
  }
  return dispatch({
    method: 'POST',
    path: `/api/workflow-work-items/${encodeURIComponent(String(args.workItemId))}/${action}`,
    body: { newAssignment: toAssignment(args), ...(args.reasonCode ? { reasonCode: args.reasonCode } : {}) },
  });
};

export const WORK_ITEM_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workItems.inbox', {
    routes: [{ method: 'GET', path: '/api/workflow-work-items/inbox' }],
    summary: 'Lists my work items: assigned to me, claimed by me, open for me to claim, or recently done.',
    purpose: 'Answer "what is in my work inbox", "what do I have to approve", "what is overdue".',
    lookupFor: 'work item',
    input: {
      type: 'object',
      properties: {
        bucket: {
          type: 'string',
          description: 'MINE_ASSIGNED (given to me), MINE_CLAIMED (I took it), AVAILABLE_TO_CLAIM (open for my roles), MINE_RECENT (recently done).',
          enum: ['MINE_ASSIGNED', 'MINE_CLAIMED', 'AVAILABLE_TO_CLAIM', 'MINE_RECENT'],
        },
        workItemType: { type: 'string', description: 'Only this kind of task.', maxLength: 200 },
        overdueOnly: { type: 'boolean', description: 'true for overdue items only.' },
        priorityMin: { type: 'integer', description: 'Lowest priority to include.' },
        priorityMax: { type: 'integer', description: 'Highest priority to include.' },
        pageSize: { type: 'integer', description: 'Rows per page.', minimum: 1, maximum: 100 },
        cursor: { type: 'string', description: 'nextCursor of the previous page.', maxLength: 200 },
      },
      required: ['bucket'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'items', description: 'Work items: id, titleText, summaryText, status, priority, due date.' }, { name: 'total', description: 'All matches.' }, { name: 'nextCursor', description: 'For the next page.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.get', {
    routes: [{ method: 'GET', path: '/api/workflow-work-items/:workItemId' }],
    summary: 'Reads one work item: its task, status, who has it, and the outcomes it accepts.',
    purpose: 'See what a task asks and which outcomes (such as APPROVED or REJECTED) can complete it.',
    input: { type: 'object', properties: { workItemId }, required: ['workItemId'], additionalProperties: false },
    output: { fields: [{ name: 'workItem', description: 'Task: titleText, summaryText, status, claimedByUserId, allowedOutcomesJson, priority, due date.' }, { name: 'formConfig', description: 'Form the step shows, if any.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.history', {
    routes: [{ method: 'GET', path: '/api/workflow-work-items/:workItemId/transitions' }],
    summary: 'Lists what happened to a work item: claimed, completed, forwarded, reassigned, escalated.',
    purpose: 'Answer "who approved this and when".',
    input: { type: 'object', properties: { workItemId }, required: ['workItemId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.comments', {
    routes: [{ method: 'GET', path: '/api/workflow-work-items/:workItemId/comments' }],
    summary: 'Lists the comments on a work item.',
    purpose: 'Read the discussion on a task.',
    input: { type: 'object', properties: { workItemId }, required: ['workItemId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.comment', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/:workItemId/comments' }],
    summary: 'Adds a comment to a work item; mentioned users are notified.',
    purpose: 'Ask a question or leave a note on a task.',
    input: {
      type: 'object',
      properties: {
        workItemId,
        text: { type: 'string', description: 'Comment text.', minLength: 1, maxLength: 4000 },
        mentionedUserIds: { type: 'array', description: 'Users to notify (from core.users.list).', items: { type: 'integer' } },
      },
      required: ['workItemId', 'text'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.workItems.claim', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/:workItemId/claim' }],
    summary: 'Takes a work item that is open for my roles, so only I can complete it.',
    purpose: 'Pick up a task before completing or forwarding it.',
    input: { type: 'object', properties: { workItemId }, required: ['workItemId'], additionalProperties: false },
    risk: 'write',
  }),
  coreOperation('core.workItems.complete', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/:workItemId/complete' }],
    summary: 'Completes a work item I have claimed with one of its outcomes, such as APPROVED or REJECTED.',
    purpose: 'Approve, reject or otherwise finish a task. Claim it first if it is not mine yet.',
    input: {
      type: 'object',
      properties: {
        workItemId,
        outcome: { type: 'string', description: 'One of the outcomes in the item\'s allowedOutcomesJson (from core.workItems.get).', minLength: 1, maxLength: 100 },
      },
      required: ['workItemId', 'outcome'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.workItems.forward', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/:workItemId/forward' }],
    summary: 'Hands a work item I have claimed to another user or role.',
    purpose: 'Pass a task on to a colleague or a team.',
    input: { type: 'object', properties: { workItemId, ...assignee }, required: ['workItemId'], additionalProperties: false },
    risk: 'write',
    run: assign('forward'),
  }),
  coreOperation('core.workItems.reassign', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/:workItemId/reassign' }],
    summary: 'Moves anyone\'s work item to another user or role (admins).',
    purpose: 'Unblock a task held by someone who is away.',
    input: { type: 'object', properties: { workItemId, ...assignee }, required: ['workItemId'], additionalProperties: false },
    risk: 'sensitive',
    run: assign('reassign'),
  }),
  coreOperation('core.workItems.addToRun', {
    routes: [{ method: 'POST', path: '/api/workflow-work-items/instance/:instanceId' }],
    summary: 'Adds an extra task to a running workflow and gives it to a user or role.',
    purpose: 'Ask someone for an extra step on a case, such as a second opinion.',
    input: {
      type: 'object',
      properties: {
        instanceId: { type: 'integer', description: 'Workflow run id (from core.workflowRuns.list).', minimum: 1 },
        titleText: { type: 'string', description: 'What the task asks.', minLength: 1, maxLength: 400 },
        summaryText: { type: 'string', description: 'More detail.', maxLength: 4000 },
        workItemType: { type: 'string', description: 'Kind of task (default: ad-hoc).', maxLength: 200 },
        allowedOutcomes: { type: 'array', description: 'Outcomes that complete it, such as DONE (default: DONE).', items: { type: 'string' } },
        userId: assignee.userId,
        roleName: assignee.roleName,
      },
      required: ['instanceId', 'titleText'],
      additionalProperties: false,
    },
    risk: 'write',
    run: async (args, { dispatch }) => {
      if ((args.userId === undefined) === (args.roleName === undefined)) {
        return { statusCode: 400, body: { error: 'Give exactly one of userId or roleName.' } };
      }
      const outcomes = Array.isArray(args.allowedOutcomes) && args.allowedOutcomes.length > 0 ? args.allowedOutcomes : ['DONE'];
      return dispatch({
        method: 'POST',
        path: `/api/workflow-work-items/instance/${encodeURIComponent(String(args.instanceId))}`,
        body: {
          workItemType: args.workItemType ?? 'ad-hoc',
          titleText: args.titleText,
          ...(args.summaryText ? { summaryText: args.summaryText } : {}),
          assignment: toAssignment(args),
          allowedOutcomes: outcomes,
        },
      });
    },
  }),
  coreOperation('core.workItems.savedFilters', {
    routes: [{ method: 'GET', path: '/api/work-item-saved-filters' }],
    summary: 'Lists my saved work inbox filters.',
    purpose: 'Find a saved filter to delete it.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.deleteSavedFilter', {
    routes: [{ method: 'DELETE', path: '/api/work-item-saved-filters/:filterId' }],
    summary: 'Deletes one of my saved work inbox filters.',
    purpose: 'Clean up saved filters.',
    input: { type: 'object', properties: { filterId: { type: 'integer', description: 'Filter id (from core.workItems.savedFilters).', minimum: 1 } }, required: ['filterId'], additionalProperties: false },
    risk: 'write',
    tags: ['destructive'],
  }),
  coreOperation('core.workItems.delegations', {
    routes: [{ method: 'GET', path: '/api/work-item-delegation-rules' }],
    summary: 'Lists my out-of-office rules: who gets my work items while I am away.',
    purpose: 'See or check my delegations.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workItems.delegate', {
    routes: [{ method: 'POST', path: '/api/work-item-delegation-rules' }],
    summary: 'Sends my new work items to a colleague between two dates (out of office).',
    purpose: 'Set up cover while I am on leave.',
    input: {
      type: 'object',
      properties: {
        delegateUserId: { type: 'integer', description: 'Colleague who gets the items (from core.users.list).', minimum: 1 },
        startAt: { type: 'string', description: 'Start, ISO date-time such as 2026-12-20T00:00:00Z.', maxLength: 40 },
        endAt: { type: 'string', description: 'End, ISO date-time; after startAt.', maxLength: 40 },
      },
      required: ['delegateUserId', 'startAt', 'endAt'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.workItems.deleteDelegation', {
    routes: [{ method: 'DELETE', path: '/api/work-item-delegation-rules/:ruleId' }],
    summary: 'Removes one of my out-of-office rules.',
    purpose: 'End a delegation early.',
    input: { type: 'object', properties: { ruleId: { type: 'integer', description: 'Rule id (from core.workItems.delegations).', minimum: 1 } }, required: ['ruleId'], additionalProperties: false },
    risk: 'write',
    tags: ['destructive'],
  }),
];
