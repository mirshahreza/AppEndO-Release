import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the background work routes (jobs.routes.ts,
 * scheduler.routes.ts). Both modules are admin-only.
 *
 * Queuing a job (`POST /api/jobs`) and adding a scheduled task (`POST /api/scheduler/tasks`) run any
 * server function by id, the same reach as the raw executor, so both are `chat-excluded`
 * (nonOperationRoutes.ts), as is replacing the whole scheduler (`PUT /api/scheduler`). Chat works
 * with jobs and tasks that already exist. `PUT /api/scheduler/tasks/:id` replaces the whole task, so
 * `core.scheduler.updateTask` reads it first and changes only the schedule fields, never the function
 * it runs or its payload.
 */

const jobId = { type: 'integer', description: 'Job id (from core.jobs.list).', minimum: 1 } as const;
const taskId = { type: 'string', description: 'Scheduled task id (from core.scheduler.list).', minLength: 1, maxLength: 120 } as const;

type SchedulerSnapshotBody = { scheduler?: { tasks?: Array<Record<string, unknown> & { id: string }> } };

const SCHEDULE_FIELDS = ['name', 'cron', 'enabled', 'note'] as const;

export const JOBS_SCHEDULER_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.jobs.list', {
    routes: [{ method: 'GET', path: '/api/jobs' }],
    summary: 'Lists recent background jobs, newest first (admins).',
    purpose: 'Answer "which jobs failed today", "is the export still running".',
    lookupFor: 'job',
    input: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Comma-separated states: pending, running, completed, failed, cancelled.', maxLength: 80 },
        limit: { type: 'integer', description: 'Most rows (default 100).', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.jobs.get', {
    routes: [{ method: 'GET', path: '/api/jobs/:id' }],
    summary: 'Reads one background job: state, progress, result or error (admins).',
    purpose: 'See why a job failed or what it produced.',
    input: { type: 'object', properties: { id: jobId }, required: ['id'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.jobs.cancel', {
    routes: [{ method: 'POST', path: '/api/jobs/:id/cancel' }],
    summary: 'Cancels a pending or running background job (admins).',
    purpose: 'Stop a job that should not finish, such as a running export or import.',
    input: { type: 'object', properties: { id: jobId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.jobs.retry', {
    routes: [{ method: 'POST', path: '/api/jobs/:id/retry' }],
    summary: 'Runs a failed or cancelled background job again (admins).',
    purpose: 'Retry a job after fixing what made it fail.',
    input: { type: 'object', properties: { id: jobId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
  }),
  coreOperation('core.scheduler.list', {
    routes: [{ method: 'GET', path: '/api/scheduler' }],
    summary: 'Lists the scheduled tasks with their schedule, last run and next run (admins).',
    purpose: 'Answer "what runs every night", "when did the cleanup last run".',
    lookupFor: 'scheduled task',
    input: NO_INPUT,
    output: { fields: [{ name: 'scheduler', description: 'Settings and tasks: id, name, enabled, cron, functionId, last and next run.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scheduler.previewCron', {
    routes: [{ method: 'GET', path: '/api/scheduler/cron/preview' }],
    summary: 'Shows the next times a cron expression would run.',
    purpose: 'Check a schedule before setting it, such as "0 2 * * *" (every night at 2:00).',
    input: {
      type: 'object',
      properties: {
        cron: { type: 'string', description: 'Cron expression, five fields: minute hour day month weekday.', minLength: 1, maxLength: 120 },
        timezone: { type: 'string', description: 'Time zone, such as Asia/Tehran (default UTC).', maxLength: 64 },
        count: { type: 'integer', description: 'How many next times (default 5).', minimum: 1, maximum: 20 },
      },
      required: ['cron'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.scheduler.updateTask', {
    routes: [{ method: 'GET', path: '/api/scheduler' }, { method: 'PUT', path: '/api/scheduler/tasks/:id' }],
    summary: 'Turns a scheduled task on or off, or changes its name, schedule or note (admins).',
    purpose: 'Pause a nightly task, or move it to another time. The function it runs is not changed.',
    input: {
      type: 'object',
      properties: {
        id: taskId,
        enabled: { type: 'boolean', description: 'true to run on schedule, false to pause.' },
        cron: { type: 'string', description: 'New cron expression (check it with core.scheduler.previewCron).', maxLength: 120 },
        name: { type: 'string', description: 'New name.', maxLength: 200 },
        note: { type: 'string', description: 'New note.', maxLength: 2000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const snapshot = await dispatch({ method: 'GET', path: '/api/scheduler' });
      if (snapshot.statusCode >= 300) return snapshot;
      const task = (snapshot.body as SchedulerSnapshotBody | null)?.scheduler?.tasks?.find((item) => item.id === args.id);
      if (!task) return { statusCode: 404, body: { error: `No scheduled task "${String(args.id)}".` } };
      const body: Record<string, unknown> = {
        name: task.name,
        enabled: task.enabled,
        functionId: task.functionId,
        cron: task.cron,
        payload: task.payload,
        note: task.note,
      };
      for (const key of SCHEDULE_FIELDS) {
        if (args[key] !== undefined) body[key] = args[key];
      }
      return dispatch({ method: 'PUT', path: `/api/scheduler/tasks/${encodeURIComponent(String(args.id))}`, body });
    },
  }),
  coreOperation('core.scheduler.runNow', {
    routes: [{ method: 'POST', path: '/api/scheduler/tasks/:id/run-now' }],
    summary: 'Runs a scheduled task once now, outside its schedule (admins).',
    purpose: 'Run the nightly task right away.',
    input: { type: 'object', properties: { id: taskId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
  }),
  coreOperation('core.scheduler.deleteTask', {
    routes: [{ method: 'DELETE', path: '/api/scheduler/tasks/:id' }],
    summary: 'Removes a scheduled task (admins).',
    purpose: 'Stop a task for good. Prefer core.scheduler.updateTask with enabled false to pause it.',
    input: { type: 'object', properties: { id: taskId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
