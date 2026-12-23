import { aiManager } from '../../../core/ai/AiManager';
import { AgentRunAbortedError } from '../../../core/ai/agent/runAbort';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../shared/api/contracts/ai/constants';

/** #203 — how many background agent runs go on at once, and how long one may take. An admin sets both. */

/** After a run was told to end, how long it gets to end by itself before its place is given away. */
export const AGENT_RUN_END_GRACE_MS = 10_000;

const agentSettings = () => aiManager.getSettings()?.agent;

export const backgroundRunsAtOnce = (): number => (
  agentSettings()?.backgroundRunsAtOnce ?? DEFAULT_AI_AGENT_SETTINGS.backgroundRunsAtOnce ?? 8
);

export const backgroundRunMaxMinutes = (): number => (
  agentSettings()?.backgroundRunMaxMinutes ?? DEFAULT_AI_AGENT_SETTINGS.backgroundRunMaxMinutes ?? 30
);

export class AgentRunTimeoutError extends Error {
  constructor(readonly minutes: number) {
    super(`The run took longer than ${minutes} minutes and was ended.`);
    this.name = 'AgentRunTimeoutError';
  }
}

/**
 * Waits for `work`, but not for ever once `signal` fired: work that does not hear the signal (a call
 * that hangs) is left behind after `graceMs`, so it cannot keep the place of another run.
 */
export const endsWithSignal = async <T>(work: Promise<T>, signal: AbortSignal, graceMs = AGENT_RUN_END_GRACE_MS): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const leftBehind = new Promise<never>((_, reject) => {
    onAbort = () => { timer = setTimeout(() => reject(new AgentRunAbortedError()), graceMs); };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([work, leftBehind]);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
};
