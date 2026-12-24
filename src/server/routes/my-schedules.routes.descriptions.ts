import { SCHEDULED_REMINDER_MIN_MINUTES } from '../../shared/api/contracts/ai/scheduledAction';
import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/** #203 — description contract of my-schedules.routes.ts. */

const id = { type: 'string', description: 'Id of the reminder or planned work, as listed.' } as const;
const ONE = { type: 'object', properties: { id }, required: ['id'], additionalProperties: false } as const;
const FIELDS = 'id, kind (reminder, or agent for work of the assistant), title, instructions, schedule (once at a time, cron, or event; with timeZone, and calendar jalali when its days are of the Persian calendar), status (active, paused, done or stopped), statusReason, nextRunAt, lastRunAt, lastRun (status, reason, late, result, error)';
const ITEM = { fields: [{ name: 'item', description: `The reminder or work: ${FIELDS}.` }] };

export const MY_SCHEDULES_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.mySchedules.list', {
    routes: [{ method: 'GET', path: '/api/ai/my-schedules' }],
    summary: 'Lists the current user\'s reminders and the work they left to the assistant for later.',
    purpose: 'Answer "what reminders do I have?" or "when does my weekly report come next?". Only the caller\'s own are returned.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: `Newest first: ${FIELDS}.` }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.events', {
    routes: [{ method: 'GET', path: '/api/ai/my-schedules/events' }],
    summary: 'Lists what can happen to the current user that the assistant can react to.',
    purpose: 'Use before proposing work with onEvent, when the user says "each time ... happens" or "as soon as ...". Installed packages add their own.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'eventType (the value for onEvent) and summary (when it happens).' }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.tasks', {
    routes: [{ method: 'GET', path: '/api/ai/my-schedules/tasks' }],
    summary: 'Lists the one-time background tasks the current user gave the assistant, with their state and answer.',
    purpose: 'Answer "is the task I gave you in the background finished?" or "what came of it?". Only the caller\'s own, newest first.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'id, title, status (pending, running, waiting_approval, completed, failed, stopped), startedAt, finishedAt, result, reason, error.' }, { name: 'totalCount', description: 'How many there are.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.stopTask', {
    routes: [{ method: 'POST', path: '/api/ai/my-schedules/tasks/:id/stop' }],
    summary: 'Cancels a one-time background task of the current user that is still in progress, with its permission.',
    purpose: 'Use when the user no longer wants a background task they started. What it already did stays done.',
    input: ONE,
    output: { fields: [{ name: 'item', description: 'The task with its new status.' }] },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.get', {
    routes: [{ method: 'GET', path: '/api/ai/my-schedules/:id' }],
    summary: 'Reads one reminder or planned work of the current user with its last 20 results.',
    purpose: 'See what planned work found or why it did not happen. Another user\'s is not found.',
    input: ONE,
    output: { fields: [{ name: 'item', description: `The reminder or work: ${FIELDS}; and runs, newest first.` }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.createReminder', {
    routes: [{ method: 'POST', path: '/api/ai/my-schedules/reminders' }],
    summary: 'Sets a reminder for the current user, once at a time or repeating.',
    purpose: 'Use when the user says "remind me to ...". At that time they get a notification with this text; nothing else happens. For work the assistant should do later, propose it on a card instead.',
    input: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What to remind of, in the user\'s language.', maxLength: 200 },
        text: { type: 'string', description: 'More detail for the notification; the title when left out.', maxLength: 2000 },
        at: { type: 'string', description: 'Once: ISO 8601 date-time with an offset, such as 2026-05-01T09:00:00+03:30. Give at or cron, not both.' },
        cron: { type: 'string', description: `Repeating: 5-field cron in the user's time zone, such as "0 9 * * 6" for Saturdays at 9. At most every ${SCHEDULED_REMINDER_MIN_MINUTES} minutes. "0 9 5 * *" with calendar jalali is the 5th of each Persian month, and "0 9 L * *" the last day.`, maxLength: 120 },
        calendar: { type: 'string', enum: ['jalali', 'gregorian'], description: 'With cron, when it names a day of the month or a month: the calendar they count in. Use the user\'s calendar unless they name another.' },
        timeZone: { type: 'string', description: 'The user\'s time zone, such as Asia/Tehran.', maxLength: 64 },
      },
      required: ['title', 'timeZone'],
      additionalProperties: false,
    },
    output: ITEM,
    risk: 'write',
  }),
  coreOperation('core.mySchedules.pause', {
    routes: [{ method: 'POST', path: '/api/ai/my-schedules/:id/pause' }],
    summary: 'Pauses a reminder or planned work of the current user until they resume it.',
    purpose: 'Use when the user wants it off for a while. Times that pass meanwhile are not made up for.',
    input: ONE,
    output: ITEM,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.resume', {
    routes: [{ method: 'POST', path: '/api/ai/my-schedules/:id/resume' }],
    summary: 'Lets a paused reminder or planned work of the current user go on from now.',
    purpose: 'Use after a pause, or when the platform paused it because it failed several times or its permission ended. An ended permission must be renewed first.',
    input: ONE,
    output: ITEM,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.stop', {
    routes: [{ method: 'POST', path: '/api/ai/my-schedules/:id/stop' }],
    summary: 'Ends a reminder or planned work of the current user for good, with the permission it had.',
    purpose: 'Use when the user no longer wants it. Its history stays; it cannot be started again.',
    input: ONE,
    output: ITEM,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.mySchedules.delete', {
    routes: [{ method: 'DELETE', path: '/api/ai/my-schedules/:id' }],
    summary: 'Ends a reminder or planned work of the current user and deletes it with its history.',
    purpose: 'Use when the user wants no trace of it in their list. It cannot be undone.',
    input: ONE,
    risk: 'write',
  }),
];
