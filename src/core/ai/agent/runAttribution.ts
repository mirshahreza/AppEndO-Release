import { AsyncLocalStorage } from 'async_hooks';

/**
 * #31 Phase 1 — audit attribution. The run id and chat session travel with the async context of
 * an agent run, so an operation the assistant calls can be recorded as "via the assistant" with
 * the run and the chat session it came from.
 */
export type RunAttribution = {
  runId: string;
  chatSessionId?: number;
  /** #243 — the user's grant a background run acts under. */
  grantId?: string;
  /** #203 — the outside program (inbound MCP key) the call was made for. */
  mcpClientId?: string;
};

/** What a call that acts for a user without their session is bound to: its token counts only with it. */
export const delegationIdOf = (attribution: Pick<RunAttribution, 'grantId' | 'mcpClientId'> | null | undefined): string | undefined => (
  attribution?.grantId ?? (attribution?.mcpClientId ? `mcp:${attribution.mcpClientId}` : undefined)
);

const runAttributionStorage = new AsyncLocalStorage<RunAttribution>();

export const runWithRunAttribution = <T>(attribution: RunAttribution, fn: () => Promise<T>): Promise<T> => (
  runAttributionStorage.run(attribution, fn)
);

export const currentRunAttribution = (): RunAttribution | undefined => runAttributionStorage.getStore();
