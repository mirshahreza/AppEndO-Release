import { AsyncLocalStorage } from 'async_hooks';

/**
 * #31 Phase 1 — audit attribution. The run id and chat session travel with the async context of
 * an agent run, so an operation the assistant calls can be recorded as "via the assistant" with
 * the run and the chat session it came from.
 */
export type RunAttribution = {
  runId: string;
  chatSessionId?: number;
};

const runAttributionStorage = new AsyncLocalStorage<RunAttribution>();

export const runWithRunAttribution = <T>(attribution: RunAttribution, fn: () => Promise<T>): Promise<T> => (
  runAttributionStorage.run(attribution, fn)
);

export const currentRunAttribution = (): RunAttribution | undefined => runAttributionStorage.getStore();
