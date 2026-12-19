import { runWithRunAbortSignal } from '../../../core/ai/agent/runAbort';
import { runWithRunAttribution } from '../../../core/ai/agent/runAttribution';
import type { AgentRunPause, AgentRunResume } from '../../../core/ai/agent/types';
import { logger } from '../../../core/logging/Logger';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { AgentService } from './agent.service';
import type { AgentRunHandle } from './agentRuns';
import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';

/**
 * #31 Phase 1 — what a run saves while it waits for the user's approval (`resume_state`): the
 * request it started from, where its loop stopped, and the decisions so far, by approval id.
 */
export type SavedAgentRunState = {
  request: unknown;
  docAccessPrincipal?: FunctionDocAccessPrincipal;
  pause: AgentRunPause;
  decisions: AgentRunResume['decisions'];
  /** #31 (decision 18) — arguments the user edited on an approval form, by approval id. */
  approvedArguments?: AgentRunResume['approvedArguments'];
  /** #31 decision 26 — the audience the run started in; it goes on in the same one. */
  audience?: AssistantAudienceScope;
};

export const parseSavedAgentRunState = (json: string): SavedAgentRunState => JSON.parse(json) as SavedAgentRunState;

const agentService = new AgentService();

/**
 * Runs an agent turn on its run record, from the chat (start) or after an approval (resume): the
 * run ends completed, stopped or failed, or waits for the user's approval with its state saved.
 */
export const driveAgentRun = async (run: AgentRunHandle, input: {
  body: unknown;
  userId: number;
  chatSessionId?: number;
  docAccessPrincipal?: FunctionDocAccessPrincipal;
  auth?: AuthRequestContext;
  resume?: AgentRunResume;
  /** #31 decision 26 — Studio or product portal, decided by the server when the run started. */
  audience?: AssistantAudienceScope;
}): Promise<void> => {
  try {
    const result = await runWithRunAttribution({
      runId: run.runId,
      ...(input.chatSessionId ? { chatSessionId: input.chatSessionId } : {}),
    }, () => runWithRunAbortSignal(run.signal, () => agentService.runStream(input.body, input.userId, (event) => {
      void run.publish(event as Record<string, unknown>);
    }, {
      ...(input.docAccessPrincipal ? { docAccessPrincipal: input.docAccessPrincipal } : {}),
      ...(input.auth ? { auth: input.auth } : {}),
      ...(input.resume ? { resume: input.resume } : {}),
      ...(input.audience ? { audience: input.audience } : {}),
    })));
    if (result.paused) {
      const saved: SavedAgentRunState = {
        request: input.body,
        ...(input.docAccessPrincipal ? { docAccessPrincipal: input.docAccessPrincipal } : {}),
        pause: result.paused,
        decisions: {},
        ...(input.audience ? { audience: input.audience } : {}),
      };
      await run.pause(JSON.stringify(saved));
      return;
    }
    await run.end('completed');
  } catch (error) {
    if (run.signal.aborted) {
      logger.info('AIAPI', 'Agent run stopped', { runId: run.runId });
      void run.publish({ type: 'error', error: 'The run was stopped.' });
      await run.end('stopped');
      return;
    }
    // Error.message is non-enumerable — logging `{ error }` alone serialized HttpErrors as
    // `{name, statusCode, body:{}}` with the actual reason invisible in app.log.
    logger.error('AIAPI', 'Agent run failed', {
      error,
      message: error instanceof Error ? error.message : String(error),
    });
    const message = error instanceof Error ? error.message : 'Failed to process agent run.';
    void run.publish({ type: 'error', error: message });
    await run.end('failed', message);
  }
};
