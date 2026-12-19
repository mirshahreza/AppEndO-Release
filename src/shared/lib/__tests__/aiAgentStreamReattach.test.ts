import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.fn();
vi.mock('../../api/client', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

const { streamAiAgentRun } = await import('../aiAgentStream');

const sse = (events: Array<Record<string, unknown>>, options: { breakAfter?: boolean } = {}) => {
  const encoder = new TextEncoder();
  const chunks = events.map((event) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.shift();
      if (next) controller.enqueue(next);
      else if (options.breakAfter) controller.error(new TypeError('network error'));
      else controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
};

beforeEach(() => {
  apiFetch.mockReset();
});

describe('#31 agent stream reattach', () => {
  it('reattaches after the stream drops and replays only what it missed', async () => {
    apiFetch
      .mockResolvedValueOnce(sse([
        { type: 'run_started', runId: 'r1' },
        { type: 'thinking', status: 'Planning', seq: 2 },
      ], { breakAfter: true }))
      .mockResolvedValueOnce(sse([
        { type: 'thinking', status: 'Reading', seq: 3 },
        { type: 'done', text: 'All done.', modelId: 'm', iterationCount: 2, seq: 4 },
        { type: 'run_ended', status: 'completed', seq: 5 },
      ]));
    const seen: string[] = [];
    const result = await streamAiAgentRun({ mode: 'agent', messages: [{ role: 'user', content: 'go' }] } as never, {
      onEvent: (event) => seen.push(event.type === 'thinking' ? `thinking:${event.status}` : event.type),
    });

    expect(result.text).toBe('All done.');
    expect(seen).toEqual(['run_started', 'thinking:Planning', 'thinking:Reading', 'done']);
    expect(apiFetch.mock.calls[1]![0]).toBe('/api/ai/agent/runs/r1/stream?after=2');
  });

  it('reports a run that was stopped elsewhere', async () => {
    apiFetch
      .mockResolvedValueOnce(sse([{ type: 'run_started', runId: 'r2' }], { breakAfter: true }))
      .mockResolvedValueOnce(sse([{ type: 'run_ended', status: 'stopped', seq: 4 }]));
    await expect(streamAiAgentRun({ mode: 'agent', messages: [] } as never, { onEvent: () => undefined }))
      .rejects.toThrow('The run was stopped.');
  });

  it('does not reattach after Stop', async () => {
    const stop = new AbortController();
    apiFetch.mockImplementationOnce(async () => {
      stop.abort();
      return sse([{ type: 'run_started', runId: 'r3' }], { breakAfter: true });
    });
    await expect(streamAiAgentRun({ mode: 'agent', messages: [] } as never, { onEvent: () => undefined, signal: stop.signal }))
      .rejects.toThrow();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
