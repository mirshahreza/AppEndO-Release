import { afterEach, describe, expect, it } from 'vitest';
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';
import { createAiSdkChat } from '../aiSdkChat';
import type { ChatWithToolsMessage, ToolCall, ToolLoopApprovalResponse, ToolLoopResult, ToolLoopTurn } from '../../IAiProvider';
import { configureEndoApprovalRecords } from '../../tools/native/endoApprovalBroker';

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

const tools = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } },
  { name: 'list_dir', description: 'List a folder', parameters: { type: 'object', properties: {} } },
];

const toolTurn = (calls: Array<{ id: string; name: string; input: string }>, text = '') => ({
  stream: convertArrayToReadableStream([
    { type: 'stream-start', warnings: [] },
    ...(text ? [
      { type: 'text-start', id: 't' },
      { type: 'text-delta', id: 't', delta: text },
      { type: 'text-end', id: 't' },
    ] : []),
    { type: 'reasoning-start', id: 'r', providerMetadata: { openai: { itemId: 'rs_1' } } },
    { type: 'reasoning-delta', id: 'r', delta: 'thinking' },
    { type: 'reasoning-end', id: 'r', providerMetadata: { openai: { itemId: 'rs_1', reasoningEncryptedContent: 'enc' } } },
    ...calls.map((call) => ({ type: 'tool-call', toolCallId: call.id, toolName: call.name, input: call.input })),
    { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
  ]),
});

const textTurn = (text: string) => ({
  stream: convertArrayToReadableStream([
    { type: 'stream-start', warnings: [] },
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
  ]),
});

type AssistantMessage = Extract<ChatWithToolsMessage, { role: 'assistant'; toolCalls?: unknown }>;

const scriptedModel = (turns: Array<ReturnType<typeof toolTurn>>) => {
  let index = 0;
  return new MockLanguageModelV4({ doStream: async () => turns[index++] as never });
};

type Harness = {
  messages: ChatWithToolsMessage[];
  turns: ToolLoopTurn[];
  sentSystems: string[];
};

/** A small orchestrator: keeps its own messages, answers each tool call, stops on a text answer. */
const runLoop = async (
  model: MockLanguageModelV4,
  answer: (turn: ToolLoopTurn) => { results: Record<string, string>; continueLoop?: boolean },
  options: {
    turnTag?: string;
    messages?: ChatWithToolsMessage[];
    needsApproval?: (call: ToolCall) => boolean;
    approvalResponses?: ToolLoopApprovalResponse[];
    runApprovedCall?: (call: ToolCall) => string;
  } = {},
) => {
  const harness: Harness = { messages: options.messages ?? [{ role: 'user', content: 'go' }], turns: [], sentSystems: [] };
  let lastAssistant: Extract<ChatWithToolsMessage, { role: 'assistant' }> | undefined;
  const deltas: string[] = [];
  const chat = createAiSdkChat({ model, turnTag: options.turnTag ?? 'openai.responses' });
  let firstStep = true;
  const result: ToolLoopResult = await chat.runToolLoop({
    tools,
    prepareStep: async () => {
      const systemContext = `system ${harness.sentSystems.length + 1}`;
      harness.sentSystems.push(systemContext);
      const approvalResponses = firstStep ? options.approvalResponses : undefined;
      firstStep = false;
      return { systemContext, messages: [...harness.messages], ...(approvalResponses ? { approvalResponses } : {}) };
    },
    needsApproval: async (call) => options.needsApproval?.(call) ?? false,
    runApprovedCall: async (call) => {
      const content = options.runApprovedCall?.(call) ?? 'approved result';
      harness.messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content });
      return content;
    },
    handleTurn: async (turn) => {
      harness.turns.push(turn);
      const { results, continueLoop } = answer(turn);
      if (turn.toolCalls.length === 0) return { toolResults: new Map(), continueLoop: false };
      lastAssistant = { role: 'assistant', content: turn.text, toolCalls: turn.toolCalls };
      harness.messages.push(lastAssistant);
      for (const call of turn.toolCalls) {
        if (turn.awaitingApproval.has(call.id)) continue;
        harness.messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: results[call.id] ?? 'none' });
      }
      return { toolResults: new Map(Object.entries(results)), continueLoop: continueLoop ?? true };
    },
    storeTurnContent: (content) => {
      if (lastAssistant) lastAssistant.providerContent = content;
    },
    onTextDelta: (delta) => deltas.push(delta),
  });
  return { ...harness, deltas, result };
};

/** Connects, sends `text` if any, and then says nothing until the call is cut off. */
const silentModel = (text = '') => new MockLanguageModelV4({
  doStream: async ({ abortSignal }: { abortSignal?: AbortSignal }) => ({
    stream: new ReadableStream({
      start(controller) {
        controller.enqueue({ type: 'stream-start', warnings: [] });
        if (text) {
          controller.enqueue({ type: 'text-start', id: 't' });
          controller.enqueue({ type: 'text-delta', id: 't', delta: text });
        }
        abortSignal?.addEventListener('abort', () => controller.error(abortSignal.reason));
      },
    }),
  }) as never,
});

describe('#203 a model that does not answer', () => {
  it.each(['', 'Half an ans'])('fails the tool loop at the time limit, so the fallback model can go on (text so far: "%s")', async (text) => {
    const chat = createAiSdkChat({ model: silentModel(text), turnTag: 'openai.responses', toolCallTimeoutMs: 30 });
    let steps = 0;
    await expect(chat.runToolLoop({
      tools,
      prepareStep: async () => { steps += 1; return { systemContext: 's', messages: [{ role: 'user', content: 'go' }] }; },
      needsApproval: async () => false,
      runApprovedCall: async () => '',
      handleTurn: async () => ({ toolResults: new Map(), continueLoop: false }),
      storeTurnContent: () => undefined,
      onTextDelta: () => undefined,
    })).rejects.toThrow(/^The model did not answer within/);
    expect(steps).toBe(1);
  });

  it('fails the other streamed calls too', async () => {
    const chat = createAiSdkChat({ model: silentModel('Half'), turnTag: 'openai.responses', timeoutMs: 30 });
    const go = [{ role: 'user' as const, content: 'go' }];
    await expect(chat.streamChat(go, undefined, () => undefined)).rejects.toThrow(/timeout|cut off/i);
    await expect(chat.chatWithToolsStream(go, tools, undefined, () => undefined)).rejects.toThrow(/timeout|cut off/i);
  });
});

describe('#31 AI SDK tool loop', () => {
  it('runs steps until a text answer, sending the orchestrator\'s own system prompt and messages each step', async () => {
    const model = scriptedModel([
      toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }, { id: 'c2', name: 'list_dir', input: '{}' }], 'Looking.'),
      textTurn('Done.'),
    ]);
    const run = await runLoop(model, (turn) => ({
      results: Object.fromEntries(turn.toolCalls.map((call) => [call.id, `result of ${call.name}`])),
    }));

    expect(run.turns.map((turn) => turn.toolCalls.map((call) => call.id))).toEqual([['c1', 'c2'], []]);
    expect(run.turns[0]!.toolCalls[0]).toEqual({ id: 'c1', name: 'read_file', args: { path: 'a.ts' } });
    expect(run.turns[0]!.text).toBe('Looking.');
    expect(run.turns[1]!.text).toBe('Done.');
    expect(run.deltas.join('')).toBe('Looking.Done.');

    expect(model.doStreamCalls).toHaveLength(2);
    const second = model.doStreamCalls[1]!.prompt;
    expect(second[0]).toMatchObject({ role: 'system', content: 'system 2' });
    const toolMessage = second.find((message) => message.role === 'tool');
    expect(JSON.stringify(toolMessage)).toContain('result of read_file');
    expect(JSON.stringify(toolMessage)).toContain('result of list_dir');
  });

  it('carries the provider\'s turn (reasoning) to the next step', async () => {
    const model = scriptedModel([
      toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }]),
      textTurn('Done.'),
    ]);
    const run = await runLoop(model, () => ({ results: { c1: 'ok' } }));

    const assistant = run.messages.find((message) => message.role === 'assistant') as { providerContent?: { provider: string; parts: Array<{ type: string }> } };
    expect(assistant.providerContent?.provider).toBe('openai.responses');
    expect(assistant.providerContent?.parts.map((part) => part.type)).toEqual(['reasoning', 'tool-call']);
    const sentAssistant = model.doStreamCalls[1]!.prompt.find((message) => message.role === 'assistant');
    expect(JSON.stringify(sentAssistant)).toContain('enc');
  });

  it('ends after a turn the orchestrator stops, without another model call', async () => {
    const model = scriptedModel([
      toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }]),
      textTurn('never sent'),
    ]);
    const run = await runLoop(model, () => ({ results: { c1: 'not executed' }, continueLoop: false }));
    expect(run.turns).toHaveLength(1);
    expect(model.doStreamCalls).toHaveLength(1);
  });

  it('ends with the orchestrator\'s error when handling a turn fails', async () => {
    const model = scriptedModel([
      toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }]),
      textTurn('never sent'),
    ]);
    await expect(runLoop(model, () => {
      throw new Error('run stopped');
    })).rejects.toThrow('run stopped');
    expect(model.doStreamCalls).toHaveLength(1);
  });

  describe('#31 approval', () => {
    afterEach(() => {
      configureEndoApprovalRecords(null);
    });

    const useSecret = (secret: string) => configureEndoApprovalRecords({
      store: { open: async () => 'r', decide: async () => undefined, close: async () => undefined },
      secret: Buffer.from(secret),
    });

    it('stops with a signed request for a call that needs approval, runs the others, and goes on once approved', async () => {
      useSecret('loop-secret');
      const paused = await runLoop(scriptedModel([
        toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }, { id: 'c2', name: 'list_dir', input: '{}' }]),
        textTurn('never sent'),
      ]), (turn) => ({
        results: Object.fromEntries(turn.toolCalls.filter((call) => !turn.awaitingApproval.has(call.id)).map((call) => [call.id, `result of ${call.name}`])),
      }), { needsApproval: (call) => call.name === 'list_dir' });

      expect(paused.turns).toHaveLength(1);
      expect([...paused.turns[0]!.awaitingApproval]).toEqual(['c2']);
      expect(paused.result.approvalRequests).toEqual([expect.objectContaining({ toolCallId: 'c2', approvalId: expect.any(String), signature: expect.any(String) })]);
      const assistant = paused.messages.find((message) => message.role === 'assistant') as { providerContent?: { parts: Array<{ type: string }> } };
      expect(assistant.providerContent?.parts.map((part) => part.type)).toContain('tool-approval-request');

      const request = paused.result.approvalRequests[0]!;
      const call = paused.turns[0]!.toolCalls.find((item) => item.id === 'c2')!;
      const approvedCalls: string[] = [];
      const resumedModel = scriptedModel([textTurn('Listed.')]);
      // The orchestrator's message repair drops a call with no result from the turn's own list.
      const repaired = paused.messages.map((message): ChatWithToolsMessage => {
        if (message.role !== 'assistant') return message;
        const turn = message as AssistantMessage;
        return { ...turn, toolCalls: (turn.toolCalls ?? []).filter((item) => item.id !== 'c2') };
      });
      const resumed = await runLoop(resumedModel, () => ({ results: {} }), {
        messages: repaired,
        needsApproval: (item) => item.name === 'list_dir',
        approvalResponses: [{ approvalId: request.approvalId, call }],
        runApprovedCall: (item) => {
          approvedCalls.push(item.id);
          return 'listed';
        },
      });
      expect(approvedCalls).toEqual(['c2']);
      expect(resumed.result.approvalRequests).toEqual([]);
      expect(resumed.turns.at(-1)!.text).toBe('Listed.');
      expect(JSON.stringify(resumedModel.doStreamCalls[0]!.prompt)).toContain('listed');
    });

    it('refuses an approval whose tool call was changed', async () => {
      useSecret('loop-secret');
      const paused = await runLoop(scriptedModel([
        toolTurn([{ id: 'c1', name: 'read_file', input: '{"path":"a.ts"}' }]),
      ]), () => ({ results: {} }), { needsApproval: () => true });
      const request = paused.result.approvalRequests[0]!;
      const tampered = paused.messages.map((message): ChatWithToolsMessage => {
        const turn = message as AssistantMessage;
        if (message.role !== 'assistant' || !turn.providerContent) return message;
        return {
          ...turn,
          providerContent: {
            ...turn.providerContent,
            parts: turn.providerContent.parts.map((part: unknown) => (
              (part as { type: string }).type === 'tool-call' ? { ...(part as object), input: { path: '/etc/passwd' } } : part
            )),
          },
        };
      });
      const approvedCalls: string[] = [];
      await expect(runLoop(scriptedModel([textTurn('never')]), () => ({ results: {} }), {
        messages: tampered,
        needsApproval: () => true,
        approvalResponses: [{ approvalId: request.approvalId, call: paused.turns[0]!.toolCalls[0]! }],
        runApprovedCall: (item) => {
          approvedCalls.push(item.id);
          return 'ran';
        },
      })).rejects.toThrow();
      expect(approvedCalls).toEqual([]);
    });
  });

  it('rethrows a model error', async () => {
    const model = new MockLanguageModelV4({
      doStream: {
        stream: convertArrayToReadableStream([
          { type: 'stream-start', warnings: [] },
          { type: 'error', error: new Error('quota exceeded') },
        ]),
      },
    });
    await expect(runLoop(model, () => ({ results: {} }))).rejects.toThrow('quota exceeded');
  });
});
