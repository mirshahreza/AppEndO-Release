import { AsyncLocalStorage } from 'async_hooks';

/**
 * #31 Phase 0 — Stop really stops. One abort signal per run, carried with the async context so
 * every model call (`fetchWithTimeout`, Gemini SDK), verify subprocess, pending approval and the
 * orchestrator loop see the same signal without threading it through every signature.
 *
 * The HTTP layer starts a run with `runWithRunAbortSignal`; the signal fires when the browser
 * disconnects or the user calls the stop endpoint.
 */

const runAbortStorage = new AsyncLocalStorage<AbortSignal>();

export class AgentRunAbortedError extends Error {
  constructor() {
    super('The run was stopped.');
    this.name = 'AgentRunAbortedError';
  }
}

export const isAgentRunAbortedError = (error: unknown): error is AgentRunAbortedError => (
  error instanceof AgentRunAbortedError
);

export const runWithRunAbortSignal = <T>(signal: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> => (
  signal ? runAbortStorage.run(signal, fn) : fn()
);

export const currentRunAbortSignal = (): AbortSignal | undefined => runAbortStorage.getStore();

export const isRunAborted = (): boolean => currentRunAbortSignal()?.aborted === true;

/** Call between steps: throws once the run has been stopped. */
export const throwIfRunAborted = (): void => {
  if (isRunAborted()) {
    throw new AgentRunAbortedError();
  }
};

/** Joins the run signal (if any) with a local one, e.g. a request timeout. */
export const withRunAbortSignal = (signal: AbortSignal): AbortSignal => {
  const runSignal = currentRunAbortSignal();
  return runSignal ? AbortSignal.any([signal, runSignal]) : signal;
};
