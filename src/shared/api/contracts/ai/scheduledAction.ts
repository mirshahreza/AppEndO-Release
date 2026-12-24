import { z } from 'zod';
import { agentEventTitleKey } from './agentDefinition';

/** #203 — what a user asked to happen later: a reminder, or work the assistant does without them. */

export type ScheduledActionKind = 'reminder' | 'agent';

export const SCHEDULED_ACTION_MAX_ACTIVE = 20;
/** The shortest time between two runs. */
export const SCHEDULED_REMINDER_MIN_MINUTES = 15;
export const SCHEDULED_AGENT_MIN_MINUTES = 60;
/** Runs one action may start from events in an hour; more events are left out. */
export const SCHEDULED_EVENT_MAX_PER_HOUR = 10;
/** A run that starts later than this after its time is marked late. */
export const SCHEDULED_LATE_MINUTES = 10;
/** Wait before the second and third try, in minutes. */
export const SCHEDULED_RETRY_MINUTES = [5, 30] as const;
/** After this many failed runs in a row the action is paused. */
export const SCHEDULED_MAX_FAILURE_STREAK = 3;
export const SCHEDULED_RUN_KEEP_DAYS = 90;

/** Events of the platform an action can wait for: each is something that happened to the user. */
export const SCHEDULED_CORE_EVENTS = ['workflow', 'workflow.escalation', 'workflow.comment'] as const;

/** Translation key that says what an event is, from the platform or from the package that brings it. */
export const scheduleEventTitleKey = (eventType: string): string => (
  (SCHEDULED_CORE_EVENTS as readonly string[]).includes(eventType) ? `endo.schedule.events.${eventType}` : agentEventTitleKey(eventType)
);

const timeZone = z.string().trim().min(1).max(64);
export const scheduleSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('once'), at: z.iso.datetime({ offset: true }), timeZone }).strict(),
  z.object({
    kind: z.literal('cron'),
    cron: z.string().trim().min(9).max(120),
    timeZone,
    /** What the day of the month and the month count in; Gregorian when left out. */
    calendar: z.enum(['gregorian', 'jalali']).optional(),
  }).strict(),
  z.object({ kind: z.literal('event'), eventType: z.string().trim().min(1).max(200), timeZone }).strict(),
]);
export type Schedule = z.infer<typeof scheduleSchema>;

/** Said to whoever names a day or a month without its calendar: guessing would run the work on the wrong day. */
export const SCHEDULE_CALENDAR_MISSING = 'This cron names a day of the month or a month: give calendar too, "jalali" for the Persian calendar or "gregorian".';

export type ScheduledActionStatus = 'active' | 'paused' | 'done' | 'stopped';
export type ScheduledRunStatus = 'pending' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'stopped' | 'skipped';

export type ScheduledRun = {
  id: string;
  status: ScheduledRunStatus;
  /** Why it was skipped or failed, as a code. */
  reason: string | null;
  dueAt: string;
  late: boolean;
  attempt: number;
  result: string | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
};

/** #243 — a task the user started from a card to run once, now, in the background. */
export type MyBackgroundTask = {
  id: string;
  title: string;
  status: Exclude<ScheduledRunStatus, 'skipped'>;
  startedAt: string;
  finishedAt: string | null;
  result: string | null;
  /** Why it failed, as a code, when the platform knows. */
  reason: string | null;
  error: string | null;
};

/** An action as its owner sees it. */
export type MyScheduledAction = {
  id: string;
  kind: ScheduledActionKind;
  title: string;
  instructions: string;
  schedule: Schedule;
  status: ScheduledActionStatus;
  /** Why the platform paused or stopped it, as a code. */
  statusReason: string | null;
  grantId: string | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  lastRun: ScheduledRun | null;
};
