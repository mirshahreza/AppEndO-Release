import { apiFetch } from '../api/client';
import type { AgentRunRequest, AgentStreamEvent } from '../api/contracts/ai/agentTypes';
import { normalizeAgentStreamEvent } from '../api/contracts/ai/agentValidators';

type AiAgentStreamHandlers = {
  onEvent: (event: AgentStreamEvent) => void;
  signal?: AbortSignal;
};

type AiAgentStreamResult = {
  text: string;
  modelId: string;
  iterationCount: number;
  sessionId?: number;
};

type RawStreamEvent = { seq?: unknown; type?: unknown; runId?: unknown; status?: unknown };

const parseSseChunk = (chunk: string): { raw: RawStreamEvent; event: AgentStreamEvent | null } | null => {
  const lines = chunk.split('\n');
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload) continue;
    let raw: RawStreamEvent;
    try {
      raw = JSON.parse(payload) as RawStreamEvent;
    } catch {
      return null;
    }
    if (raw.type === 'run_ended') return { raw, event: null };
    try {
      return { raw, event: normalizeAgentStreamEvent(raw) };
    } catch {
      return { raw, event: null };
    }
  }
  return null;
};

/** #31 — waits before each try to reattach to a run whose stream dropped. */
const REATTACH_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000];

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
});

const streamErrorMessage = async (response: Response, fallback: string) => {
  const data = await response.json().catch(() => ({}));
  return typeof data.error === 'string' ? data.error : response.statusText || fallback;
};

/**
 * Runs an agent turn. The run is a server record that outlives the connection (#31): when the
 * stream drops before the run ends, this reattaches to the run and replays the events it missed.
 */
export async function streamAiAgentRun(
  payload: AgentRunRequest,
  handlers: AiAgentStreamHandlers,
): Promise<AiAgentStreamResult> {
  const response = await apiFetch('/api/ai/agent/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: handlers.signal,
  });

  if (!response.ok) {
    throw new Error(await streamErrorMessage(response, 'Agent stream failed.'));
  }

  let finalText = '';
  let modelId = payload.modelId || '';
  let iterationCount = 0;
  let sessionId = payload.sessionId;
  let runId: string | undefined;
  let lastSeq = 0;
  let finished = false;

  /** Reads one SSE response; returns when it ends. Throws on an `error` event. */
  const readStream = async (stream: Response) => {
    const reader = stream.body?.getReader();
    if (!reader) {
      throw new Error('Streaming is not supported in this browser.');
    }
    const decoder = new TextDecoder();
    let buffer = '';
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const part of parts) {
        const parsed = parseSseChunk(part);
        if (!parsed) continue;
        const { raw, event } = parsed;
        if (typeof raw.seq === 'number') lastSeq = Math.max(lastSeq, raw.seq);
        if (raw.type === 'run_started' && typeof raw.runId === 'string') runId = raw.runId;
        if (raw.type === 'run_ended') {
          finished = true;
          if (raw.status !== 'completed') {
            throw new Error(raw.status === 'stopped' ? 'The run was stopped.' : 'The run ended before it finished.');
          }
          break;
        }
        if (!event) continue;

        handlers.onEvent(event);

        if (event.type === 'text_delta') {
          finalText += event.text;
        } else if (event.type === 'done') {
          finalText = event.text || finalText;
          modelId = event.modelId || modelId;
          iterationCount = event.iterationCount;
          sessionId = event.sessionId ?? sessionId;
          finished = true;
        } else if (event.type === 'error') {
          finished = true;
          throw new Error(event.error || 'Agent stream failed.');
        }
      }
    }
  };

  let dropped: unknown;
  try {
    await readStream(response);
  } catch (error) {
    if (finished || handlers.signal?.aborted) throw error;
    dropped = error;
  }

  for (const delay of REATTACH_DELAYS_MS) {
    if (finished || !runId || handlers.signal?.aborted) break;
    // eslint-disable-next-line no-await-in-loop
    await sleep(delay, handlers.signal);
    if (handlers.signal?.aborted) break;
    try {
      // eslint-disable-next-line no-await-in-loop
      const reattached = await apiFetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/stream?after=${lastSeq}`, {
        signal: handlers.signal,
      });
      if (!reattached.ok) {
        // eslint-disable-next-line no-await-in-loop
        throw new Error(await streamErrorMessage(reattached, 'Could not reconnect to the run.'));
      }
      // eslint-disable-next-line no-await-in-loop
      await readStream(reattached);
    } catch (error) {
      if (finished || handlers.signal?.aborted) throw error;
      dropped = error;
    }
  }

  if (!finished && !handlers.signal?.aborted && (dropped || runId)) {
    throw dropped instanceof Error ? dropped : new Error('The connection to the run was lost.');
  }

  return { text: finalText, modelId, iterationCount, sessionId };
}
