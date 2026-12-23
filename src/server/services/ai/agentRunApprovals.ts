import { randomUUID } from 'node:crypto';
import {
  decideEndoApprovalRecord,
  type EndoApprovalDecision,
  type EndoApprovalSettledListener,
} from '../../../core/ai/tools/native/endoApprovalBroker';
import type { AgentPendingApproval, ApprovedToolArguments } from '../../../core/ai/agent/types';
import { stripToolCallMetaArgs } from '../../../core/ai/agent/toolCallMeta';
import { logger } from '../../../core/logging/Logger';
import { getRecordEventRequestScope } from '../../domain/client-context/requestAls';
import { toFunctionDocAccessPrincipal } from '../../utils/functionDocAccess';
import { claimWaitingAgentRun, listWaitingAgentRuns, readAgentRunResumeState, updateWaitingAgentRunState } from './agentRuns';
import { enqueueAgentTaskResumeJob } from '../../domain/jobs/jobRepository';
import { AgentStoppedError } from './agentStopGate';
import { driveAgentRun, parseSavedAgentRunState } from './agentRunDriver';
import { operationRegistry } from '../api-catalog/operationRegistry';
import { mergeApprovedArguments } from '../api-catalog/operationExecutor';
import { RUN_OPERATION_TOOL_NAME } from './mcp/builtin/apiCatalogTools';
import { parseAssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';

/**
 * #31 Phase 1 — a run that waits for the user's approval. The user decides on the chat card or in
 * the Personal Inbox; both complete the same work item, and the Workflow Engine hands the signed
 * decision to `onEndoApprovalSettled`, which saves it on the run. Once every approval of the run
 * is decided, the run is claimed back and goes on in this request, as the user who decided. A
 * background task's run (#243) goes on in a new job instead.
 */

/** A decision can arrive while the run is still saving its pause: look again for a moment. */
const FIND_ATTEMPTS = 20;
const FIND_WAIT_MS = 250;

const findWaitingApproval = async (approvalId: string, userId: number): Promise<{ runId: string; approval: AgentPendingApproval } | null> => {
  for (let attempt = 0; attempt < FIND_ATTEMPTS; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    for (const run of await listWaitingAgentRuns(userId)) {
      const approval = parseSavedAgentRunState(run.resumeState).pause.approvals.find((item) => item.approvalId === approvalId);
      if (approval) return { runId: run.runId, approval };
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, FIND_WAIT_MS));
  }
  return null;
};

/** Goes on with a run whose approvals are all decided: in the request that decided, or in a job (#243). */
export const resumeAgentRun = async (runId: string): Promise<void> => {
  const waiting = await readAgentRunResumeState(runId);
  if (waiting?.status !== 'waiting_approval' || !waiting.resumeState) return;
  const { agentTask } = parseSavedAgentRunState(waiting.resumeState);
  if (agentTask) {
    // The job claims the run; until then it keeps waiting, so Stop still ends it.
    await enqueueAgentTaskResumeJob({ ...agentTask, attemptId: randomUUID(), resumeRunId: runId });
    return;
  }
  const claimed = await claimWaitingAgentRun(runId).catch((error: unknown) => {
    // The emergency stop ended the run; its chat sees that on the run's stream.
    if (error instanceof AgentStoppedError) return null;
    throw error;
  });
  if (!claimed) return;
  const saved = parseSavedAgentRunState(claimed.resumeState);
  // The run goes on as its owner, with the owner's own request (identity for operations).
  const req = getRecordEventRequestScope()?.req;
  const ownerRequest = req && String(req.auth?.userId) === String(claimed.userId) ? req : undefined;
  if (!ownerRequest) {
    logger.warn('AgentRunApprovals', 'A run resumed without its owner\'s request: operations cannot run as the user', { runId });
  }
  await driveAgentRun(claimed.handle, {
    body: saved.request,
    userId: claimed.userId,
    ...(claimed.chatSessionId ? { chatSessionId: claimed.chatSessionId } : {}),
    ...(ownerRequest
      ? { docAccessPrincipal: toFunctionDocAccessPrincipal(ownerRequest), auth: ownerRequest.auth }
      : saved.docAccessPrincipal ? { docAccessPrincipal: saved.docAccessPrincipal } : {}),
    resume: {
      ...saved.pause,
      decisions: saved.decisions,
      ...(saved.approvedArguments ? { approvedArguments: saved.approvedArguments } : {}),
    },
    // #31 decision 26 — the run goes on in the audience it started in, not the deciding page's.
    audience: parseAssistantAudienceScope(saved.audience),
  });
};

/** The Workflow Engine reported a signed decision: save it, and go on once all are decided. */
export const onEndoApprovalSettled: EndoApprovalSettledListener = async ({ approvalId, userId, decision }) => {
  const found = await findWaitingApproval(approvalId, userId);
  if (!found) {
    logger.warn('AgentRunApprovals', 'A decided approval has no waiting run', { approvalId });
    return;
  }
  const next = await updateWaitingAgentRunState(found.runId, (json) => {
    const saved = parseSavedAgentRunState(json);
    if (saved.decisions[approvalId]) return null;
    saved.decisions[approvalId] = decision;
    return JSON.stringify(saved);
  });
  if (!next) return;
  const saved = parseSavedAgentRunState(next);
  if (!saved.pause.approvals.every((approval) => saved.decisions[approval.approvalId])) return;
  // The run can take minutes: the decision is answered now, the run goes on in the background.
  void resumeAgentRun(found.runId).catch((error) => {
    logger.error('AgentRunApprovals', 'A run could not go on after its approval', { runId: found.runId, error });
  });
};

export type AgentApprovalDecisionResult = 'decided' | 'not_found';

/** #31 (decision 18) — arguments sent with a decision that cannot be used; nothing was decided. */
export class InvalidApprovalArgumentsError extends Error {}

/**
 * #31 (decision 18) — the arguments the user approved on an API call's form, checked against the
 * operation's input. Null when they are the model's own (nothing edited).
 */
const prepareApprovedArguments = (approval: AgentPendingApproval, userArguments: unknown): ApprovedToolArguments | null => {
  if (approval.ask.kind !== 'api' || !approval.ask.form || approval.call.name !== RUN_OPERATION_TOOL_NAME) {
    throw new InvalidApprovalArgumentsError('Only an API call with a form takes arguments.');
  }
  if (!userArguments || typeof userArguments !== 'object' || Array.isArray(userArguments)) {
    throw new InvalidApprovalArgumentsError('arguments must be an object.');
  }
  const operation = operationRegistry.get(approval.ask.subject);
  if (!operation) throw new InvalidApprovalArgumentsError('The operation of this approval no longer exists.');
  const callArgs = stripToolCallMetaArgs(approval.call.args ?? {});
  const original = callArgs.arguments && typeof callArgs.arguments === 'object' && !Array.isArray(callArgs.arguments)
    ? callArgs.arguments as Record<string, unknown>
    : {};
  const merged = mergeApprovedArguments(operation, original, userArguments as Record<string, unknown>);
  if (!merged.ok) throw new InvalidApprovalArgumentsError(merged.message);
  return merged.edited ? { arguments: merged.arguments, redacted: merged.redacted } : null;
};

/** Saves (or, with null, removes) the edited arguments of one undecided approval. False: already decided. */
const saveApprovedArguments = async (runId: string, approvalId: string, approved: ApprovedToolArguments | null): Promise<boolean> => {
  const next = await updateWaitingAgentRunState(runId, (json) => {
    const saved = parseSavedAgentRunState(json);
    if (saved.decisions[approvalId]) return null;
    const approvedArguments = { ...(saved.approvedArguments ?? {}) };
    if (approved) approvedArguments[approvalId] = approved;
    else delete approvedArguments[approvalId];
    saved.approvedArguments = approvedArguments;
    return JSON.stringify(saved);
  });
  return next !== null;
};

/**
 * The chat card: the run owner decides one approval of a waiting run. #31 (decision 18) — an
 * approved API call can carry the arguments the user edited on its form; they are checked, saved
 * on the run, kept with the record's decision (secrets redacted), and the call runs with them.
 */
export const decideAgentRunApproval = async (
  approvalId: string,
  userId: number,
  decision: EndoApprovalDecision,
  userArguments?: unknown,
): Promise<AgentApprovalDecisionResult> => {
  const found = await findWaitingApproval(approvalId, userId);
  if (!found) return 'not_found';
  let approved: ApprovedToolArguments | null = null;
  if (userArguments !== undefined) {
    if (decision !== 'approved') throw new InvalidApprovalArgumentsError('Arguments go only with an approval.');
    approved = prepareApprovedArguments(found.approval, userArguments);
    if (approved && !(await saveApprovedArguments(found.runId, approvalId, approved))) return 'not_found';
  }
  try {
    if (found.approval.recordId) {
      await decideEndoApprovalRecord(
        found.approval.recordId,
        userId,
        decision,
        approved ? { argumentsEditedByUser: true, arguments: approved.redacted } : undefined,
      );
    } else {
      await onEndoApprovalSettled({ approvalId, userId, decision });
    }
  } catch (error) {
    if (approved) await saveApprovedArguments(found.runId, approvalId, null).catch(() => undefined);
    throw error;
  }
  return 'decided';
};
