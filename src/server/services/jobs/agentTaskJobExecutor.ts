import { runErrorText } from '../../../core/ai/agent/runErrorText';
import { refreshAgentOverrides } from '../ai/agentOverrides.service';
import { aiManager } from '../../../core/ai/AiManager';
import type { AgentMessage } from '../../../core/ai/agent/types';
import type { AgentMode, AgentRunRequest } from '../../../shared/api/contracts/ai/agentTypes';
import type { AiPageContext } from '../../../shared/api/contracts/ai/pageContext';
import type { TurnExecutionProfile } from '../../../core/ai/agent/turnExecutionProfile';
import type { AiCapabilityPackId } from '../../../shared/api/contracts/ai/capabilityPacks';
import type { OperationRisk } from '../../../shared/api/contracts/api-catalog/types';
import type { AgentTaskJobEnvelope } from '../../domain/jobs/jobTypes';
import { logger } from '../../../core/logging/Logger';
import { resolveAgentRunContext } from '../ai/agent.service';
import { withChatUntrustedContent } from '../ai/chatUntrustedContent';
import { registerBuiltinCapabilityPacks } from '../ai/mcp/builtin';
import { holdMcpServers, registerMcpTools } from '../ai/mcp/mcpToolAdapter';
import { formatRunCultureBlock } from '../../../core/ai/agent/runCultureContext';
import { userCultureContext } from '../culture/userCulture.service';
import { runWithRunAbortSignal } from '../../../core/ai/agent/runAbort';
import { runWithRunAttribution } from '../../../core/ai/agent/runAttribution';
import { runWithAiUsageContext } from '../../../core/ai/usage/aiUsageMeter';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { AgentStoppedError, assertAgentMayWork } from '../ai/agentStopGate';
import { DelegatedGrantRefusedError, openDelegatedGrant, recordDelegatedGrantRefusal } from '../ai/delegatedGrants.service';
import { claimWaitingAgentRun, startAgentRun, withChatAgent } from '../ai/agentRuns';
import { parseSavedAgentRunState, type SavedAgentRunState } from '../ai/agentRunDriver';
import { isProductAudience } from '../../../shared/api/contracts/ai/assistantAudience';
import { AgentRunTimeoutError, backgroundRunMaxMinutes, endsWithSignal } from './agentRunLimits';
import { AgentRunNotDoneError, followOperations, judgeBackgroundRun } from './backgroundRunOutcome';
import type { WorkDoneNote } from '../../../shared/api/contracts/ai/workReason';
import { backgroundRunRules, CHAT_ONLY_TOOL_NAMES, unusedOperationsReminder } from './backgroundRunRules';

/**
 * p-98/p-102 V5 Phase P11 section V5-21 async/background execution — executes one agent turn as a
 * background job instead of blocking an HTTP request. Reuses the exact same production entry
 * point the synchronous chat path uses (`aiManager.processAgentRun` → `AgentOrchestrator.run()`)
 * — this is not a second, parallel agent-execution path (`ANTI-SCAFFOLD-RULES.md` q1/q12).
 *
 * p-102 — this used to call `aiManager.processAgentRun` with no `prepareRegistry` at all, meaning
 * a background run only ever got the narrow M2g tool set (prune/artifact tools) — no
 * search_codebase, no read_file, no draft_*, nothing capability-pack- or MCP-provided. Now resolves
 * tool access through `resolveAgentRunContext` — the exact same resolver the synchronous chat path
 * (`agent.service.ts:runStream`) uses — so a background run sees the same tools a foreground run
 * of the same request would.
 *
 * DoD (phase doc, literal): a large task must be able to leave the session UI and later resume/reconstruct
 * results from AgentEventStore (Phase 01). Passing `taskId`/`attemptId` through is what
 * makes that literally true: `AgentEventStore` durably persists every event as it happens (P09 §
 * V5-13), so even if this job process crashes or the caller never polls again immediately, a
 * later `loadEventLog(taskId, attemptId)` + `replayOperationalState` reconstructs exact progress
 * — see `crashRecovery.test.ts` for the same mechanism already proven under a crash scenario.
 *
 * `maxAttempts: 1` on the enqueue side (`jobRepository.ts`) is deliberate: this job type does not
 * lean on the generic job-retry mechanism for its own resilience — P09's `pendingUnknownOutcomes`
 * gate already governs whether a resumed run may safely repeat a specific tool call, at a finer
 * grain than "retry the whole job." A caller wanting to explicitly resume after a failure should
 * enqueue a NEW job with the SAME taskId/attemptId, not rely on `retryFailedJob`.
 *
 * #243 — a call that needs the user's approval does not hold the worker: the run is saved as
 * `waiting_approval` with this envelope and the job ends. The user decides in the Personal Inbox,
 * and a new job (`resumeRunId`) goes on with the same run.
 *
 * #243 — operations run only under the task's grant (`grantId`): the executor reads it before each
 * one. A task without a grant has no identity, and its operations are refused. The grant covers
 * operations only, so no other tool gets the user's access from it.
 *
 * #203 — a run has `agent.backgroundRunMaxMinutes`; the wait for an approval does not count, and
 * going on after it starts a new count. Then its signal fires and it ends as failed
 * (`AgentRunTimeoutError`), also when something in it hangs and does not hear the signal.
 *
 * #203 — the model's answer does not make the work done: `judgeBackgroundRun` reads what the allowed
 * operations answered, and work that was not done ends as failed (`AgentRunNotDoneError`).
 */
export type AgentTaskJobResult = {
  /** `not_waiting`: the run to go on with was stopped, or another job already took it. */
  outcome: 'completed' | 'waiting_approval' | 'not_waiting';
  runId: string;
  text: string;
  taskId: string;
  attemptId: string;
  modelId: string;
  iterationCount: number;
  /** Done, and the user hears this with it. */
  note?: WorkDoneNote;
};

/** #243 — a task whose grant ended, or was made for other work, does not start or go on. */
const assertTaskGrant = async (envelope: AgentTaskJobEnvelope, grantId: string): Promise<Array<{ operationId: string; risk: OperationRisk }>> => {
  try {
    const { grant } = await openDelegatedGrant(grantId, {
      ownerUserId: envelope.actorUserId,
      ...(envelope.scheduled
        ? { subjectKind: 'scheduled_action', subjectId: envelope.scheduled.actionId }
        : envelope.workflowStep
          ? { subjectKind: 'workflow_step', subjectId: envelope.workflowStep.subjectId }
          : { subjectKind: 'agent_task', subjectId: envelope.taskId }),
    });
    return grant.operations.map((operation) => ({ operationId: operation.operationId, risk: operation.contract.risk }));
  } catch (error) {
    if (error instanceof DelegatedGrantRefusedError) await recordDelegatedGrantRefusal(grantId, error.reason, envelope.actorUserId);
    throw error;
  }
};

export const executeAgentTaskForJob = async (
  envelope: AgentTaskJobEnvelope,
  /** #203 — told the agent run's id as soon as it has one. */
  onRun?: (runId: string) => Promise<void>,
): Promise<AgentTaskJobResult> => {
  const messages: AgentMessage[] = envelope.messages.map((message) => ({
    role: message.role,
    content: message.content,
    toolCallId: message.toolCallId,
    name: message.name,
    // #203 — an event's text and a workflow's data were written elsewhere, as an attached file was: untrusted.
    // #327 P3 — so may be the instructions of a task proposed in a chat that had read such content.
    ...(envelope.scheduled?.fromEvent || envelope.workflowStep || envelope.fromUntrustedChat ? { carriesAttachedFiles: true } : {}),
  }));

  const timeZone = envelope.scheduled?.timeZone ?? envelope.workflowStep?.timeZone;

  // `pageContext` is stored loosely (`Record<string, unknown>`) on the job envelope since it's
  // opaque JSON round-tripping through the job payload column; it originated from a real
  // `AiPageContext` at enqueue time (see `agent.routes.ts`'s request body), so the cast is safe.
  const pageContext = envelope.pageContext as AiPageContext | undefined;

  // Same shape `agent.service.ts:runStream` normalizes an HTTP body into — reconstructed here
  // from the already-validated envelope, not re-parsed from raw input.
  const request: AgentRunRequest = {
    sessionId: envelope.sessionId,
    mode: envelope.mode,
    messages: envelope.messages,
    modelId: envelope.modelId,
    pageContext,
    enabledCapabilityPackIds: envelope.enabledCapabilityPackIds,
    enabledMcpServerIds: envelope.enabledMcpServerIds,
  };

  const sessionId = Number(envelope.sessionId);
  const chatSessionId = Number.isInteger(sessionId) && sessionId > 0 ? sessionId : undefined;
  // #242 — a task sent from a chat runs as that chat's agent, by today's settings of the agents.
  await refreshAgentOverrides();
  const audience = envelope.audience && await withChatAgent(envelope.audience, chatSessionId);
  // #31 decision 26 — a task started in a product portal runs as the product assistant.
  const productAudience = isProductAudience(audience);

  // #31 — a background run is a run record too (trigger `job`): its events are stored, and Stop
  // on the run fires its abort signal.
  const claimed = envelope.resumeRunId ? await claimWaitingAgentRun(envelope.resumeRunId) : null;
  if (envelope.resumeRunId && !claimed) {
    return {
      outcome: 'not_waiting',
      runId: envelope.resumeRunId,
      text: '',
      taskId: envelope.taskId,
      attemptId: envelope.attemptId,
      modelId: envelope.modelId ?? '',
      iterationCount: 0,
    };
  }
  const run = claimed?.handle ?? await startAgentRun({
    userId: envelope.actorUserId,
    trigger: 'job',
    agent: agentRegistry.forAudience(audience),
    ...(chatSessionId ? { chatSessionId } : {}),
    origin: envelope.scheduled ? (envelope.scheduled.fromEvent ? 'event' : 'schedule') : envelope.workflowStep ? 'workflow' : 'task',
    ...(envelope.grantId ? { grantId: envelope.grantId } : {}),
  });
  const minutes = backgroundRunMaxMinutes();
  const deadline = new AbortController();
  const deadlineTimer = setTimeout(() => deadline.abort(), minutes * 60_000);
  deadlineTimer.unref?.();
  const signal = AbortSignal.any([run.signal, deadline.signal]);
  let releaseMcpServers: (() => Promise<void>) | undefined;
  try {
    await onRun?.(run.runId);
    if (claimed && claimed.userId !== envelope.actorUserId) throw new Error('The run belongs to another user.');
    const allowedOperations = envelope.grantId ? await assertTaskGrant(envelope, envelope.grantId) : [];
    const allowed = allowedOperations.map((operation) => operation.operationId);
    run.noteOperations(allowed);
    // #203 — a stopped package holds the work that was allowed to use it, before it begins.
    await assertAgentMayWork({ userId: envelope.actorUserId, operationIds: allowed });
    // #203 — read inside the run: when it fails (AI turned off, no access), the run's record says so.
    const {
      effectiveMcpServers,
      runCapabilityScope,
      enabledMcpServers,
      mcpAccessContext,
      persistedHistorySummary,
      userMemoryBlock,
    } = await resolveAgentRunContext(request, envelope.actorUserId, audience);
    // #31 — no chat page here: the culture the user last used; a scheduled action has its own time zone.
    const runCulture = await userCultureContext(envelope.actorUserId, timeZone ? { timeZone } : {});
    releaseMcpServers = holdMcpServers(enabledMcpServers.map((server) => server.id));
    const saved = claimed ? parseSavedAgentRunState(claimed.resumeState) : null;
    const work = followOperations(saved?.operationTries);
    for (const { approvalId, call } of saved?.pause.approvals ?? []) {
      if (saved?.decisions[approvalId] === 'denied') work.decline(String(call.args?.operationId ?? '').trim());
    }
    // #31 decision 28 — a background run is metered for, and budgeted as, the user who started it.
    const result = await endsWithSignal(runWithRunAttribution({ runId: run.runId, ...(envelope.grantId ? { grantId: envelope.grantId } : {}) }, () => runWithAiUsageContext({ userId: envelope.actorUserId }, () => runWithRunAbortSignal(signal, () => withChatUntrustedContent(chatSessionId, envelope.actorUserId, () => aiManager.processAgentRun({
      messages: saved?.pause.messages ?? messages,
      // #243 — only a run with a user can ask for approval; without one, gated calls are refused.
      actorUserId: envelope.actorUserId,
      ...(saved ? {
        resume: {
          ...saved.pause,
          decisions: saved.decisions,
          ...(saved.approvedArguments ? { approvedArguments: saved.approvedArguments } : {}),
        },
      } : {}),
      mode: envelope.mode as AgentMode,
      executionProfile: productAudience ? 'agent_lookup' : envelope.executionProfile as TurnExecutionProfile,
      useEngineeringPipeline: productAudience ? false : envelope.useEngineeringPipeline,
      ...(audience ? { audience: audience } : {}),
      modelId: envelope.modelId,
      pageContext,
      enabledMcpServerIds: runCapabilityScope.mcpServerIds,
      enabledCapabilityPackIds: runCapabilityScope.packIds as AiCapabilityPackId[],
      mcpAccessContext,
      persistedHistorySummary,
      runCultureBlock: `${formatRunCultureBlock(runCulture)}\n\n${backgroundRunRules(envelope.workflowStep ? undefined : envelope.title)}`,
      userMemoryBlock,
      taskId: envelope.taskId,
      attemptId: envelope.attemptId,
      // No live SSE connection is watching a background job — warnings go to the log instead of
      // an onEvent stream nobody is listening to; the run itself is unaffected either way.
      prepareRegistry: async (registry) => {
        registerBuiltinCapabilityPacks(registry, runCapabilityScope.packIds);
        registry.withdraw(CHAT_ONLY_TOOL_NAMES);
        const mcpResult = await registerMcpTools(
          registry,
          effectiveMcpServers,
          runCapabilityScope.mcpServerIds,
        );
        mcpResult.warnings.forEach((warning) => {
          logger.warn('AgentTaskJob', `MCP registration warning for task ${envelope.taskId}: ${warning.message}`, {
            serverId: warning.serverId,
          });
        });
      },
      // A run that goes on after an approval has shown that it asks the right way.
      ...(allowed.length > 0 && !saved ? { beforeFinish: () => unusedOperationsReminder(allowed, work.succeeded()) } : {}),
      onEvent: (event) => {
        work.onEvent(event);
        void run.publish(event as Record<string, unknown>);
      },
    }))))), signal);
    let note: WorkDoneNote | undefined;
    if (result.paused) {
      const { resumeRunId: _resumed, ...agentTask } = envelope;
      const state: SavedAgentRunState = {
        request,
        pause: result.paused,
        decisions: {},
        ...(audience ? { audience: audience } : {}),
        agentTask,
        operationTries: work.tries,
      };
      await run.pause(JSON.stringify(state));
    } else {
      const outcome = judgeBackgroundRun(allowedOperations, work.tries, result.unfinished);
      if (outcome.done === false) throw new AgentRunNotDoneError(outcome.reason, result.text, outcome.operationId);
      note = outcome.note;
      await run.end('completed');
    }

    return {
      outcome: result.paused ? 'waiting_approval' : 'completed',
      runId: run.runId,
      text: result.text,
      taskId: envelope.taskId,
      attemptId: envelope.attemptId,
      modelId: result.modelId,
      iterationCount: result.iterationCount,
      ...(note ? { note } : {}),
    };
  } catch (error) {
    if (error instanceof AgentStoppedError || run.stoppedByAdmin()) {
      const stopped = new AgentStoppedError();
      await run.end('stopped', stopped.message);
      throw stopped;
    }
    if (run.signal.aborted) {
      await run.end('stopped');
    } else if (deadline.signal.aborted) {
      const timeout = new AgentRunTimeoutError(minutes);
      await run.end('failed', timeout.message);
      throw timeout;
    } else {
      await run.end('failed', runErrorText(error));
    }
    throw error;
  } finally {
    clearTimeout(deadlineTimer);
    await releaseMcpServers?.();
  }
};
