import { Router, type Express, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { SCHEDULE_CALENDAR_MISSING, scheduleSchema } from '../../shared/api/contracts/ai/scheduledAction';
import { cronNamesDate } from '../../shared/lib/cronCalendar';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth } from '../middleware/auth.middleware';
import { onUserEvent } from '../services/ai/scheduledActionRunner';
import {
  createScheduledAction,
  deleteOwnScheduledAction,
  listOwnScheduledActions,
  listUserEvents,
  pauseOwnScheduledAction,
  readOwnScheduledAction,
  resumeOwnScheduledAction,
  stopOwnScheduledAction,
} from '../services/ai/scheduledActions.service';
import { listOwnBackgroundTasks, stopOwnBackgroundTask } from '../services/ai/myBackgroundTasks.service';
import { setUserEventListener } from '../services/notifications/userEvents';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * #203 — the signed-in user's own scheduled work (`/api/ai/my-schedules`): reminders, and what they
 * left to the assistant for later. Another user's is 404. Work of the assistant starts only from
 * the proposal card (`POST /api/ai/my-grants`); here it is read, paused, resumed, stopped and
 * deleted. A background run reaches none of it. Mounted before `mountAiRoutes`.
 */

const callerId = (req: Request): number => {
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return userId;
};

const onError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (!isHttpError(error)) return false;
    res.status(error.statusCode).json({ success: false, error: error.message });
    return true;
  },
};

const refuseGrantedRun = (req: Request, res: Response, next: NextFunction): void => {
  if (readAssistantDispatchMark(req)?.grantId) {
    res.status(403).json({ success: false, error: 'A background run cannot use or change scheduled work.' });
    return;
  }
  next();
};

const reminderSchema = z.object({
  title: z.string().trim().min(1).max(200),
  text: z.string().trim().max(2_000).optional(),
  at: z.string().trim().min(1).optional(),
  cron: z.string().trim().min(1).optional(),
  calendar: z.enum(['gregorian', 'jalali']).optional(),
  timeZone: z.string().trim().min(1).max(64),
}).strict();

export const mountMySchedulesRoutes = (app: Express): void => {
  // Every process hears the events of its own requests; the runs start on the worker leader.
  setUserEventListener(async (event) => { await onUserEvent(event); });

  const own = Router();
  own.get('/', asyncHandler(async (req: Request, res: Response) => {
    const items = await listOwnScheduledActions(callerId(req));
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load your scheduled work.', onError));

  own.get('/events', asyncHandler(async (_req: Request, res: Response) => {
    const items = listUserEvents();
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load the events.', onError));

  // Tasks that run once, now: seen and stopped here too, so the user has one place for all of it.
  own.get('/tasks', asyncHandler(async (req: Request, res: Response) => {
    const items = await listOwnBackgroundTasks(callerId(req));
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load your background tasks.', onError));

  own.post('/tasks/:id/stop', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await stopOwnBackgroundTask(String(req.params.id), callerId(req)) });
  }, 'Failed to stop the background task.', onError));

  own.get('/:id', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await readOwnScheduledAction(String(req.params.id), callerId(req)) });
  }, 'Failed to load the scheduled work.', onError));

  own.post('/reminders', asyncHandler(async (req: Request, res: Response) => {
    const parsed = reminderSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid reminder.');
    const { title, text, at, cron, calendar, timeZone } = parsed.data;
    if (Boolean(at) === Boolean(cron)) throw new HttpError(400, 'Give either at or cron.');
    if (cron && !calendar && cronNamesDate(cron)) throw new HttpError(400, SCHEDULE_CALENDAR_MISSING);
    const schedule = scheduleSchema.safeParse(at ? { kind: 'once', at, timeZone } : { kind: 'cron', cron, timeZone, ...(calendar ? { calendar } : {}) });
    if (!schedule.success) throw new HttpError(400, at ? 'at must be an ISO 8601 date-time with an offset.' : 'Invalid cron.');
    const item = await createScheduledAction({
      ownerUserId: callerId(req), kind: 'reminder', title, instructions: text || title, schedule: schedule.data,
    });
    res.status(201).json({ success: true, item });
  }, 'Failed to save the reminder.', onError));

  const change = (action: (id: string, userId: number) => Promise<unknown>) => asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await action(String(req.params.id), callerId(req)) });
  }, 'Failed to change the scheduled work.', onError);
  own.post('/:id/pause', change(pauseOwnScheduledAction));
  own.post('/:id/resume', change(resumeOwnScheduledAction));
  own.post('/:id/stop', change(stopOwnScheduledAction));

  own.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
    await deleteOwnScheduledAction(String(req.params.id), callerId(req));
    res.json({ success: true });
  }, 'Failed to delete the scheduled work.', onError));

  app.use('/api/ai/my-schedules', requireAuth, refuseGrantedRun, own);
};
