import { randomUUID } from 'node:crypto';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';
import { operationVisibleToAudience } from '../../../shared/api/contracts/ai/assistantAudience';
import {
  AGENT_TASK_GRANT_DAYS,
  DELEGATED_GRANT_DEFAULT_DAYS,
  DELEGATED_GRANT_MAX_DAYS,
  SCHEDULED_ONCE_GRANT_EXTRA_DAYS,
  startGrantedTaskInputSchema,
  type DelegatedGrant,
} from '../../../shared/api/contracts/ai/delegatedGrant';
import type { MyScheduledAction, Schedule } from '../../../shared/api/contracts/ai/scheduledAction';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { enqueueAgentTaskJob } from '../../domain/jobs/jobRepository';
import { HttpError } from '../../errors/HttpError';
import type { OperationExecutor } from '../api-catalog/operationExecutor';
import { mayCarryUntrustedContent } from './chatUntrustedContent';
import { createDelegatedGrant, hasDelegatedGrantFor, revokeOwnDelegatedGrant } from './delegatedGrants.service';
import { assertRoomForScheduledAction, checkSchedule, createScheduledAction } from './scheduledActions.service';

/** How long the user's permission for the work lasts, by when it runs. Throws 400 for a time too far away. */
export const grantDaysFor = (schedule: Schedule | undefined, now: Date = new Date()): number => {
  if (!schedule) return AGENT_TASK_GRANT_DAYS;
  if (schedule.kind !== 'once') return DELEGATED_GRANT_DEFAULT_DAYS;
  const days = Math.ceil((new Date(schedule.at).getTime() - now.getTime()) / 86_400_000) + SCHEDULED_ONCE_GRANT_EXTRA_DAYS;
  if (days > DELEGATED_GRANT_MAX_DAYS) {
    throw new HttpError(400, `The assistant can be given work at most ${DELEGATED_GRANT_MAX_DAYS - SCHEDULED_ONCE_GRANT_EXTRA_DAYS} days ahead.`);
  }
  return days;
};

/**
 * #243 — the user confirmed a proposal card: their grant is saved and the background task starts
 * under it, now or on its schedule (#203). The body is what the card showed; whose grant it is comes from the session, and every
 * operation is checked again as this user.
 */
export const startGrantedTask = async (
  body: unknown,
  user: { userId: number; principal: FunctionDocAccessPrincipal; audience: AssistantAudienceScope },
  executor: Pick<OperationExecutor, 'visibleOperations'>,
): Promise<{ grant: DelegatedGrant; jobId?: number; action?: MyScheduledAction }> => {
  const parsed = startGrantedTaskInputSchema.safeParse(body ?? {});
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid task.');
  const input = parsed.data;
  const visible = new Map((await executor.visibleOperations({ principal: user.principal, actorUserId: user.userId, audience: user.audience }))
    .filter(({ operation }) => operationVisibleToAudience(operation, user.audience))
    .map((item) => [item.operation.id, item]));
  const hidden = input.operations.find((item) => !visible.has(item.operationId));
  if (hidden) throw new HttpError(400, `Operation "${hidden.operationId}" is not available to you.`);
  const skill = input.skillId ? agentRegistry.listSkills().find((item) => item.id === input.skillId) : undefined;
  if (input.skillId && !skill) throw new HttpError(400, `Skill "${input.skillId}" is not available.`);
  const { schedule } = input;
  const subjectKind = schedule ? 'scheduled_action' : 'agent_task';
  if (await hasDelegatedGrantFor(subjectKind, input.proposalId)) throw new HttpError(409, 'This task was already started.');
  if (schedule) {
    checkSchedule(schedule, 'agent');
    await assertRoomForScheduledAction(user.userId);
  }

  // #327 P3 — the assistant wrote these instructions: what its chat had read may speak through them.
  const fromUntrustedChat = await mayCarryUntrustedContent(input.sessionId, user.userId);
  const grant = await createDelegatedGrant({
    ownerUserId: user.userId,
    subjectKind,
    subjectId: input.proposalId,
    title: input.title,
    agentKey: agentRegistry.forAudience(user.audience).key,
    skillId: skill?.id ?? null,
    skillVersion: skill?.version ?? null,
    operations: input.operations,
    maxRisk: input.operations.some((item) => visible.get(item.operationId)!.risk !== 'read') ? 'write' : 'read',
    days: grantDaysFor(schedule),
    createdVia: 'chat',
  }, await apiCatalogRepository.listOverrides());
  if (schedule) {
    try {
      const action = await createScheduledAction({
        actionKey: input.proposalId,
        ownerUserId: user.userId,
        kind: 'agent',
        title: input.title,
        instructions: input.instructions,
        schedule,
        grantId: grant.id,
        skillId: skill?.id ?? null,
        ...(input.modelId ? { modelId: input.modelId } : {}),
        audience: user.audience,
        fromUntrustedChat,
      });
      return { grant, action };
    } catch (error) {
      await revokeOwnDelegatedGrant(grant.id, user.userId);
      throw error;
    }
  }
  try {
    const jobId = await enqueueAgentTaskJob({
      taskId: input.proposalId,
      attemptId: randomUUID(),
      actorUserId: user.userId,
      sessionId: input.sessionId,
      mode: 'agent',
      messages: [{
        role: 'user',
        content: [
          input.instructions,
          '',
          `Allowed operations: ${input.operations.map((item) => item.operationId).join(', ')}.`,
          ...(skill ? [`Use the skill ${skill.id}.`] : []),
        ].join('\n'),
      }],
      executionProfile: 'agent_implement',
      modelId: input.modelId,
      title: input.title,
      createdBy: user.userId,
      audience: user.audience,
      grantId: grant.id,
      fromUntrustedChat,
    });
    return { grant, jobId };
  } catch (error) {
    // No task, so no permission for it either.
    await revokeOwnDelegatedGrant(grant.id, user.userId);
    throw new HttpError(429, error instanceof Error ? error.message : 'The task could not be started.');
  }
};
