import { randomUUID } from 'node:crypto';
import { currentRunAttribution } from '../../../../../core/ai/agent/runAttribution';
import type { ToolExecutionContext } from '../../../../../core/ai/agent/types';
import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import { operationVisibleToAudience } from '../../../../../shared/api/contracts/ai/assistantAudience';
import {
  DELEGATED_GRANT_FREE_TEXT_MAX,
  DELEGATED_GRANT_MAX_OPERATIONS,
  grantPreApprovalSchema,
  type GrantOperationView,
} from '../../../../../shared/api/contracts/ai/delegatedGrant';
import { SCHEDULE_CALENDAR_MISSING, SCHEDULED_CORE_EVENTS, scheduleSchema, type Schedule } from '../../../../../shared/api/contracts/ai/scheduledAction';
import { cronNamesDate } from '../../../../../shared/lib/cronCalendar';
import { isHttpError } from '../../../../errors/HttpError';
import type { OperationExecutor } from '../../../api-catalog/operationExecutor';
import { grantOperationView, isGrantableOperation } from '../../delegatedGrants.service';
import { grantDaysFor } from '../../grantedTasks.service';
import { checkSchedule } from '../../scheduledActions.service';
import { saveChatUntrustedContentNow } from '../../chatUntrustedContent';
import { preApprovalProblem } from '../../grantPreApproval';
import { listVisibleSkills } from './agentSkillTools';
import { resolveOperationExecutor, toOperationCaller } from './apiCatalogTools';

/**
 * #243 — the assistant proposes a background task: a card shows the user what it would do and what
 * it may use. Proposing gives nothing; the user's own click makes the grant and starts the task.
 */

export const PROPOSE_BACKGROUND_TASK_TOOL_NAME = 'propose_background_task';

const refuse = (error: string, summary: string) => ({ ok: false as const, error, summary });
const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

class ScheduleArgumentError extends Error {}

/** The schedule the model asked for with `at`, `cron` or `onEvent`; none: the job runs once, now. */
const scheduleFrom = (args: Record<string, unknown>): Schedule | undefined => {
  const at = textOf(args.at);
  const cron = textOf(args.cron);
  const eventType = textOf(args.onEvent);
  const given = [at, cron, eventType].filter(Boolean).length;
  if (given === 0) return undefined;
  if (given > 1) throw new ScheduleArgumentError('Give only one of at, cron and onEvent.');
  const timeZone = textOf(args.timeZone);
  if (!timeZone) throw new ScheduleArgumentError('timeZone is required with at, cron or onEvent: use the one from the run context.');
  const calendar = textOf(args.calendar) || undefined;
  if (cron && !calendar && cronNamesDate(cron)) throw new ScheduleArgumentError(SCHEDULE_CALENDAR_MISSING);
  const parsed = scheduleSchema.safeParse(
    at ? { kind: 'once', at, timeZone } : cron ? { kind: 'cron', cron, timeZone, ...(calendar ? { calendar } : {}) } : { kind: 'event', eventType, timeZone },
  );
  if (!parsed.success) throw new ScheduleArgumentError(at ? 'at must be an ISO 8601 date-time with an offset.' : parsed.error.issues[0]?.message ?? 'Invalid schedule.');
  return parsed.data;
};

/**
 * The operations a proposal asks for. A skill given among them, or alone, means the operations it
 * lists; each is still checked and shown on the card.
 */
export const proposedOperations = (
  args: Record<string, unknown>,
  skillOperations: (skillId: string) => readonly string[] | undefined,
): { wanted: Array<[string, unknown]>; skillId: string } => {
  const asked = args.operations && typeof args.operations === 'object' && !Array.isArray(args.operations)
    ? Object.entries(args.operations as Record<string, unknown>)
    : [];
  const wanted = new Map(asked.filter(([id]) => !skillOperations(id)));
  const named = asked.map(([id]) => id).filter((id) => skillOperations(id));
  const skillId = textOf(args.skillId) || named[0] || '';
  for (const id of named.length > 0 || wanted.size > 0 ? named : [skillId]) {
    for (const operationId of skillOperations(id) ?? []) if (!wanted.has(operationId)) wanted.set(operationId, {});
  }
  return { wanted: [...wanted], skillId };
};

export const executeProposeBackgroundTask = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  executor?: OperationExecutor,
) => {
  if (!context?.emit || currentRunAttribution()?.grantId) {
    return refuse('no_chat', 'A background task can only be proposed to a user in a chat.');
  }
  const title = textOf(args.title).slice(0, 200);
  const instructions = textOf(args.instructions);
  if (!title || !instructions || instructions.length > 8_000) {
    return refuse('invalid_arguments', 'title and instructions (at most 8000 characters) are required.');
  }
  const resolved = executor ?? (await resolveOperationExecutor());
  const skills = new Map((await listVisibleSkills(context, resolved)).map(({ skill }) => [skill.id, skill]));
  const { wanted, skillId } = proposedOperations(args, (id) => skills.get(id)?.operations);
  if (wanted.length === 0 || wanted.length > DELEGATED_GRANT_MAX_OPERATIONS) {
    return refuse('invalid_arguments', `operations must name 1 to ${DELEGATED_GRANT_MAX_OPERATIONS} operations from find_operations.`);
  }
  const visible = new Map((await resolved.visibleOperations(toOperationCaller(context)))
    .filter(({ operation }) => operationVisibleToAudience(operation, context.audience))
    .map((item) => [item.operation.id, item]));
  const operations: GrantOperationView[] = [];
  for (const [operationId, value] of wanted) {
    const found = visible.get(operationId);
    if (!found) {
      return refuse('unknown_operation', `No operation "${operationId}" for this user. The keys of operations are operation ids: call find_skills, and find_operations for what the job needs, then propose again with those ids and the skill that fits as skillId.`);
    }
    if (!isGrantableOperation(found.operation, found.risk)) {
      return refuse('not_grantable', `"${operationId}" runs only when the user is there. Leave it out, or do it here in the chat.`);
    }
    const allowsAhead = value && typeof value === 'object' && Object.keys(value).length > 0;
    const preApproval = allowsAhead ? grantPreApprovalSchema.safeParse(value) : null;
    if (preApproval && !preApproval.success) {
      return refuse('invalid_arguments', `"${operationId}": ${preApproval.error.issues[0]?.message ?? 'invalid fixed or free values'}. Its value is {}, so that a write asks the user each time, or {"fixed": {...}, "free": {...}}; never the arguments of a call.`);
    }
    const problem = preApproval ? preApprovalProblem(found.operation, found.risk, preApproval.data) : null;
    if (problem) return refuse('invalid_arguments', `"${operationId}" cannot be allowed ahead of time: ${problem}.`);
    operations.push(grantOperationView(
      { operationId, ...(preApproval ? { preApproval: preApproval.data } : {}) },
      found.risk === 'read' ? 'read' : 'write',
    ));
  }
  if (skillId && !skills.has(skillId)) {
    return refuse('unknown_skill', `No skill "${skillId}" for this user. Use find_skills first.`);
  }
  let schedule: Schedule | undefined;
  let nextRuns: string[] = [];
  let days: number;
  try {
    schedule = scheduleFrom(args);
    if (schedule) nextRuns = checkSchedule(schedule, 'agent').slice(0, 3).map((at) => at.toISOString());
    days = grantDaysFor(schedule);
  } catch (error) {
    if (!isHttpError(error) && !(error instanceof ScheduleArgumentError)) throw error;
    return refuse('invalid_arguments', error.message);
  }
  await saveChatUntrustedContentNow(context.actorUserId);
  context.emit({
    type: 'grant_proposal',
    proposalId: randomUUID(),
    title,
    instructions,
    ...(skillId ? { skillId } : {}),
    operations,
    days,
    ...(schedule ? { schedule, nextRuns } : {}),
  });
  return {
    ok: true as const,
    summary: 'The user sees the proposal on a card. Nothing has started and nothing is allowed yet: only their click on the card starts it. Do not say it is running.',
    data: { proposed: true },
  };
};

export const createBackgroundTaskTools = (): NativeToolDefinition[] => [
  {
    name: PROPOSE_BACKGROUND_TASK_TOOL_NAME,
    description: 'Propose to do a job without the user: in the background now, later once, again and again, or each time something happens to them. The user gets a card with the job, the operations it may use and for how long, and starts it themselves; proposing runs nothing and gives no access. Use it when the user asks for work to be done in the background or without them. For a plain reminder use the operation core.mySchedules.createReminder instead. Name every operation the job needs, and no others.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short name of the job, in the user\'s language.' },
        instructions: { type: 'string', description: 'The whole job in plain words, in the user\'s language, with every id and detail it needs: the background run does not see this chat.' },
        operations: {
          type: 'object',
          description: `The operations it may use. Each key is an operation id that find_operations returned, so call find_operations first; example: {"orders.reports.weekly": {}}. Value {}: a read runs, a write asks the user each time. To let a write run without asking, give {"fixed": {field: value}, "free": {field: maxLength}}: fixed holds the exact values the user asked for (recipient, record, amount), free names only the text fields you will write, each with its longest length (at most ${DELEGATED_GRANT_FREE_TEXT_MAX}). Every required field must be in one of them.`,
        },
        at: { type: 'string', description: 'Run once at this time: ISO 8601 with an offset, such as 2026-05-01T09:00:00+03:30.' },
        cron: { type: 'string', description: 'Run again and again: 5-field cron in the user\'s time zone, such as "0 9 * * 6" for Saturdays at 9. At most once an hour. "0 9 5 * *" with calendar jalali is the 5th of each Persian month, and "0 9 L * *" the last day.' },
        calendar: { type: 'string', description: 'jalali or gregorian. With cron, when it names a day of the month or a month: the calendar they count in. Use the user\'s calendar from the run context unless they name another.' },
        onEvent: { type: 'string', description: `Run each time this happens to the user: ${SCHEDULED_CORE_EVENTS.join(', ')}, or another eventType from the operation core.mySchedules.events.` },
        timeZone: { type: 'string', description: 'The user\'s time zone from the run context. Required with at, cron or onEvent.' },
        skillId: { type: 'string', description: 'The skill the job follows, from find_skills. Give it whenever a skill fits the job.' },
      },
      required: ['title', 'instructions', 'operations'],
    },
    execute: async (args, context) => executeProposeBackgroundTask(args, context),
  },
];
