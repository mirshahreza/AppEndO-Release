import { compareRisk, type OperationRisk } from '../../../shared/api/contracts/api-catalog/types';
import type { WorkDoneNote, WorkNotDoneReason } from '../../../shared/api/contracts/ai/workReason';
import { RUN_OPERATION_TOOL_NAME } from '../ai/mcp/builtin/apiCatalogTools';

/**
 * #203 — what a background run really did, read from the answers of the operations it called. The
 * model's own closing words are not asked: "I sent it" after a refused call is still not sent.
 */

export type OperationTry = {
  /** Calls the operation accepted. */
  done: number;
  /** The last call did not go well (and the user did not refuse it). */
  lastFailed: boolean;
  /** The user refused it when asked. */
  declined: boolean;
};
export type RunOperationTries = Record<string, OperationTry>;

type AllowedOperation = { operationId: string; risk: OperationRisk };

export type BackgroundRunOutcome =
  | { done: true; note?: WorkDoneNote }
  | { done: false; reason: WorkNotDoneReason; operationId?: string };

const NOT_DONE_MESSAGES: Record<WorkNotDoneReason, string> = {
  step_limit: 'The run was cut at its limit of steps before the work was done.',
  // The same words as the model gateway's own error, so an admin reads the same cause.
  budget_spent: 'The AI budget for this period is spent.',
  nothing_ran: 'The run ended without doing its work: no operation it was allowed went through.',
  change_failed: 'The run ended after a change that did not go through',
};

/** The model gave an answer, and the work is not done. */
export class AgentRunNotDoneError extends Error {
  constructor(readonly reason: WorkNotDoneReason, readonly text: string, operationId?: string) {
    super(operationId ? `${NOT_DONE_MESSAGES[reason]}: ${operationId}.` : NOT_DONE_MESSAGES[reason]);
    this.name = 'AgentRunNotDoneError';
  }
}

/** Follows the operations a run calls. `earlier`: what it did before it waited for an approval. */
export const followOperations = (earlier: RunOperationTries = {}) => {
  const tries: RunOperationTries = structuredClone(earlier);
  const open = new Map<string, string>();
  const of = (operationId: string): OperationTry => (tries[operationId] ??= { done: 0, lastFailed: false, declined: false });
  return {
    tries,
    onEvent(event: { type: string; toolCallId?: string; name?: string; args?: Record<string, unknown>; result?: { ok: boolean } }): void {
      if (event.type === 'tool_start' && event.name === RUN_OPERATION_TOOL_NAME) {
        const operationId = String(event.args?.operationId ?? '').trim();
        if (operationId) open.set(event.toolCallId ?? '', operationId);
        return;
      }
      const operationId = event.type === 'tool_result' ? open.get(event.toolCallId ?? '') : undefined;
      if (!operationId) return;
      open.delete(event.toolCallId ?? '');
      const item = of(operationId);
      if (event.result?.ok) item.done += 1;
      item.lastFailed = !event.result?.ok;
    },
    decline(operationId: string): void {
      const item = of(operationId);
      item.declined = true;
      item.lastFailed = false;
    },
    succeeded: (): ReadonlySet<string> => new Set(Object.keys(tries).filter((id) => tries[id]!.done > 0)),
  };
};

/**
 * Without a permission for operations there is nothing to compare with, so only a cut run counts
 * as not done. A read that failed is not a failure of the work: "no such record" is an answer too.
 */
export const judgeBackgroundRun = (
  allowed: readonly AllowedOperation[],
  tries: RunOperationTries,
  unfinished?: 'limit' | 'budget',
): BackgroundRunOutcome => {
  if (unfinished) return { done: false, reason: unfinished === 'budget' ? 'budget_spent' : 'step_limit' };
  if (allowed.length === 0) return { done: true };
  const changes = allowed.filter((item) => compareRisk(item.risk, 'read') > 0);
  const tryOf = (item: AllowedOperation): OperationTry | undefined => tries[item.operationId];
  const changed = changes.some((item) => tryOf(item)?.done);
  const failed = changes.find((item) => tryOf(item)?.lastFailed);
  if (failed && !changed) return { done: false, reason: 'change_failed', operationId: failed.operationId };
  if (!allowed.some((item) => tryOf(item)?.done || tryOf(item)?.declined)) return { done: false, reason: 'nothing_ran' };
  if (failed) return { done: true, note: 'some_failed' };
  return changes.length > 0 && !changed ? { done: true, note: 'no_change' } : { done: true };
};
