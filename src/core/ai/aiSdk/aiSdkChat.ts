import {
  generateText,
  jsonSchema,
  Output,
  stepCountIs,
  streamText,
  type AssistantModelMessage,
  type LanguageModel,
  type ModelMessage,
  type SystemModelMessage,
  type ToolSet,
} from 'ai';
import { withRunAbortSignal } from '../agent/runAbort';
import { endoToolApprovalSecret } from '../tools/native/endoApprovalBroker';
import type {
  ChatMessage,
  ChatStreamHandler,
  ChatWithToolsMessage,
  ChatWithToolsResult,
  ProviderTurnContent,
  StructuredOutputSpec,
  ToolCall,
  ToolDefinition,
  ToolLoopApprovalRequest,
  ToolLoopRequest,
  ToolLoopResult,
} from '../IAiProvider';
import { computeCacheBreakpointIndexes } from '../providers/promptCacheBreakpoints';

/**
 * #31 Phase 1 — the one place that imports the AI SDK core (`ai`). Providers hand it a model
 * object they built from Settings; it never receives a string model id, because a string with no
 * provider is routed to the paid Vercel AI Gateway (guard: `aiSdkImportBoundary.test.ts`).
 *
 * `chatWithTools` is a single model step: tools have no `execute`, so the SDK returns the model's
 * tool calls. `runToolLoop` lets the SDK run the steps of a whole tool loop, while the AppEndO
 * orchestrator keeps the conversation, the gates and the tools (see `ToolLoopRequest`).
 *
 * A tool step's assistant turn is returned whole as `providerContent` (reasoning with its
 * encrypted content or signature, text, and tool calls with their provider data such as Gemini
 * thought signatures) and sent back unchanged on the next request, so the model keeps its chain
 * of thought across tool steps.
 */

type AssistantPart = Exclude<AssistantModelMessage['content'], string>[number];
type ProviderOptions = NonNullable<Extract<AssistantPart, { type: 'reasoning' }>['providerOptions']>;

/** A provider-built model object; string ids are excluded on purpose (no gateway routing). */
export type AiSdkModel = Exclude<LanguageModel, string>;

export type AiSdkCallSettings = {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  seed?: number;
  stopSequences?: string[];
  presencePenalty?: number;
  frequencyPenalty?: number;
};

export type AiSdkChatOptions = {
  model: AiSdkModel;
  /** Tag stored with an assistant turn so only this provider reads it back. */
  turnTag: string;
  timeoutMs?: number;
  /** Longer limit for tool-calling steps (tool arguments can carry whole files). */
  toolCallTimeoutMs?: number;
  settings?: AiSdkCallSettings;
  /** Built per call: e.g. a prompt cache key that depends on the system prompt. */
  providerOptions?: (input: { system?: string; hasTools: boolean }) => ProviderOptions | undefined;
  /**
   * Explicit prompt caching (Anthropic): these provider options mark the system prompt and up to
   * `maxMessageBreakpoints` recent messages as cache breakpoints.
   */
  cache?: { providerOptions: ProviderOptions; maxMessageBreakpoints: number };
};

const DEFAULT_TIMEOUT_MS = 60_000;

const joinSystem = (systemContext: string | undefined, messages: Array<{ role: string; content: string }>) => {
  const parts = [
    systemContext?.trim(),
    ...messages.filter((message) => message.role === 'system').map((message) => message.content.trim()),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join('\n\n') : undefined;
};

/** The stored provider turn, kept consistent with the tool calls still in the history. */
const storedTurnParts = (content: ProviderTurnContent, toolCalls: ToolCall[]): AssistantPart[] => {
  const parts = content.parts as AssistantPart[];
  // #31 — a call that waits for approval has no result yet, but its signed approval request
  // needs the call itself, so it stays in the turn.
  const ids = new Set([
    ...toolCalls.map((call) => call.id),
    ...parts.flatMap((part) => (part.type === 'tool-approval-request' ? [part.toolCallId] : [])),
  ]);
  return parts.filter((part) => part.type !== 'tool-call' || ids.has(part.toolCallId));
};

/** Our message list → AI SDK model messages. Exported for tests. */
export const toModelMessages = (
  messages: ChatWithToolsMessage[],
  turnTag: string,
  cache?: AiSdkChatOptions['cache'],
): ModelMessage[] => {
  const cached = cache ? computeCacheBreakpointIndexes(messages, cache.maxMessageBreakpoints) : new Set<number>();
  const toolNameById = new Map<string, string>();
  const result: ModelMessage[] = [];
  messages.forEach((message, index) => {
    const marks = cached.has(index) && cache ? { providerOptions: cache.providerOptions } : {};
    if (message.role === 'system') return;
    if (message.role === 'user') {
      const media = 'media' in message ? message.media ?? [] : [];
      if (!media.length) {
        result.push({ role: 'user', content: message.content, ...marks });
        return;
      }
      // #31 — multi-part: the text, then each image or file as its own part (bytes, not base64 text).
      result.push({
        role: 'user',
        content: [
          ...(message.content.trim() ? [{ type: 'text' as const, text: message.content }] : []),
          ...media.map((part) => (part.kind === 'image'
            ? { type: 'image' as const, image: part.data, mediaType: part.mediaType }
            : { type: 'file' as const, data: part.data, mediaType: part.mediaType, filename: part.name })),
        ],
        ...marks,
      });
      return;
    }
    if (message.role === 'tool') {
      result.push({
        role: 'tool',
        content: [{
          type: 'tool-result',
          toolCallId: message.toolCallId,
          toolName: message.name ?? toolNameById.get(message.toolCallId) ?? 'tool',
          output: { type: 'text', value: message.content },
        }],
        ...marks,
      });
      return;
    }
    const toolCalls = 'toolCalls' in message ? message.toolCalls ?? [] : [];
    if (toolCalls.length === 0) {
      result.push({ role: 'assistant', content: message.content, ...marks });
      return;
    }
    toolCalls.forEach((call) => toolNameById.set(call.id, call.name));
    const stored = 'providerContent' in message && message.providerContent?.provider === turnTag
      ? storedTurnParts(message.providerContent, toolCalls)
      : undefined;
    const storedCallIds = new Set((stored ?? []).flatMap((part) => (part.type === 'tool-call' ? [part.toolCallId] : [])));
    result.push({
      role: 'assistant',
      content: stored && toolCalls.every((call) => storedCallIds.has(call.id))
        ? stored
        : [
          ...(message.content.trim() ? [{ type: 'text' as const, text: message.content }] : []),
          ...toolCalls.map((call) => ({
            type: 'tool-call' as const,
            toolCallId: call.id,
            toolName: call.name,
            input: call.args ?? {},
          })),
        ],
      ...marks,
    });
  });
  return result;
};

const toToolSet = (tools: ToolDefinition[]): ToolSet => Object.fromEntries(tools.map((definition) => [
  definition.name,
  {
    description: definition.description,
    inputSchema: jsonSchema(definition.parameters as Parameters<typeof jsonSchema>[0]),
  },
]));

const readToolCalls = (calls: Array<{ toolCallId: string; toolName: string; input: unknown }>): ToolCall[] => (
  calls.map((call) => ({
    id: call.toolCallId,
    name: call.toolName,
    args: call.input && typeof call.input === 'object' ? call.input as Record<string, unknown> : {},
  }))
);

/** The step's assistant message, kept whole for the next request. */
const readTurn = (responseMessages: ModelMessage[], turnTag: string): ProviderTurnContent | undefined => {
  const parts = responseMessages.flatMap((message) => (
    message.role === 'assistant' && Array.isArray(message.content) ? message.content : []
  ));
  return parts.length > 0 ? { provider: turnTag, parts } : undefined;
};

const systemInstructions = (system: string | undefined, cache: AiSdkChatOptions['cache']): string | SystemModelMessage | undefined => (
  system && cache ? { role: 'system', content: system, providerOptions: cache.providerOptions } : system
);

const callBase = (options: AiSdkChatOptions, system: string | undefined, hasTools: boolean) => ({
  model: options.model,
  system: systemInstructions(system, options.cache),
  ...options.settings,
  providerOptions: options.providerOptions?.({ system, hasTools }),
  abortSignal: withRunAbortSignal(AbortSignal.timeout(
    (hasTools ? options.toolCallTimeoutMs : undefined) ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  )),
  // Retries stay with the AppEndO fallback chain (`callWithProviderFallback`), as before.
  maxRetries: 0,
  stopWhen: stepCountIs(1),
});

type StreamPart = {
  type: string;
  text?: string;
  error?: unknown;
  /** Of an `abort` part: why the call was cut off. */
  reason?: string;
  approvalId?: string;
  signature?: string;
  isAutomatic?: boolean;
  toolCall?: { toolCallId: string };
};

/** Consume a stream: push text deltas, rethrow the first stream error, return the approval requests. */
const drain = async (
  stream: AsyncIterable<StreamPart>,
  onTextDelta?: ChatStreamHandler,
): Promise<ToolLoopApprovalRequest[]> => {
  const approvalRequests: ToolLoopApprovalRequest[] = [];
  for await (const part of stream) {
    if (part.type === 'text-delta' && part.text) onTextDelta?.(part.text);
    // A call cut off by its time limit (or by Stop) ends the stream with this part, not with an error.
    // Unnoticed it looks like a finished call, and the run would ask the same silent model again and again.
    if (part.type === 'abort') throw new Error(part.reason?.replace(/^\w*Error: /, '') || 'The model call was cut off before it answered.');
    if (part.type === 'error') throw part.error instanceof Error ? part.error : new Error(String(part.error));
    if (part.type === 'tool-approval-request' && !part.isAutomatic && part.approvalId && part.toolCall) {
      approvalRequests.push({
        approvalId: part.approvalId,
        toolCallId: part.toolCall.toolCallId,
        ...(part.signature ? { signature: part.signature } : {}),
      });
    }
  }
  return approvalRequests;
};

const withTurn = (text: string, calls: ToolCall[], turn: ProviderTurnContent | undefined): ChatWithToolsResult => ({
  text,
  toolCalls: calls,
  ...(turn && calls.length > 0 ? { providerContent: turn } : {}),
});

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // A step that fails is reported by the loop itself, not as an unhandled rejection.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
};

const NOT_RUN_RESULT = JSON.stringify({ ok: false, error: 'not_executed', summary: 'Not executed.' });

/**
 * #31 — the SDK runs the steps; each tool's `execute` waits until the orchestrator has handled the
 * whole turn (`handleTurn`, called when the model call ends), so no tool runs on its own.
 *
 * A tool call that needs the user's approval (`needsApproval`) gets an approval request the SDK
 * signs with `experimental_toolApprovalSecret`, and the loop stops after that turn. On resume the
 * approved calls come back as approval responses: the SDK checks each signature against its tool
 * call, and only then runs the call (`runApprovedCall`) before the first model call.
 */
const runToolLoop = async (options: AiSdkChatOptions, request: ToolLoopRequest): Promise<ToolLoopResult> => {
  const turnTag = options.turnTag;
  const modelCallTimeoutMs = options.toolCallTimeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutController = new AbortController();
  let modelCallTimer: ReturnType<typeof setTimeout> | undefined;
  let failure: unknown;
  let stopAfterTurn = false;
  let turnResults = deferred<ReadonlyMap<string, string>>();
  let stepDone = deferred<void>();

  const startModelCall = () => {
    clearTimeout(modelCallTimer);
    modelCallTimer = setTimeout(() => {
      timeoutController.abort(new Error(`The model did not answer within ${Math.round(modelCallTimeoutMs / 1000)} s.`));
    }, modelCallTimeoutMs);
  };
  const fail = (error: unknown) => {
    failure ??= error;
    turnResults.reject(error);
  };
  const stepInput = (input: { systemContext: string; messages: ChatWithToolsMessage[] }) => ({
    system: input.systemContext,
    messages: toModelMessages(input.messages, turnTag, options.cache),
    providerOptions: options.providerOptions?.({ system: input.systemContext, hasTools: true }),
  });

  const firstInput = await request.prepareStep();
  const first = stepInput(firstInput);
  const approvedCallIds = new Set((firstInput.approvalResponses ?? []).map((response) => response.call.id));
  if (firstInput.approvalResponses?.length) {
    first.messages.push({
      role: 'tool',
      content: firstInput.approvalResponses.map((response) => ({
        type: 'tool-approval-response' as const,
        approvalId: response.approvalId,
        approved: true,
      })),
    });
  }
  const tools: ToolSet = Object.fromEntries(request.tools.map((definition) => [
    definition.name,
    {
      description: definition.description,
      inputSchema: jsonSchema(definition.parameters as Parameters<typeof jsonSchema>[0]),
      execute: async (input: unknown, { toolCallId }: { toolCallId: string }) => {
        if (approvedCallIds.delete(toolCallId)) {
          return request.runApprovedCall(readToolCalls([{ toolCallId, toolName: definition.name, input }])[0]!);
        }
        return (await turnResults.promise).get(toolCallId) ?? NOT_RUN_RESULT;
      },
    },
  ]));

  let approvalRequests: ToolLoopApprovalRequest[] = [];
  startModelCall();
  try {
    const result = streamText({
      model: options.model,
      system: systemInstructions(first.system, options.cache),
      messages: first.messages,
      ...options.settings,
      providerOptions: first.providerOptions,
      tools,
      toolApproval: async ({ toolCall }) => (
        await request.needsApproval(readToolCalls([toolCall])[0]!) ? 'user-approval' : undefined
      ),
      experimental_toolApprovalSecret: endoToolApprovalSecret(),
      abortSignal: withRunAbortSignal(timeoutController.signal),
      maxRetries: 0,
      stopWhen: () => stopAfterTurn,
      prepareStep: async ({ stepNumber }) => {
        if (stepNumber === 0) return undefined;
        await stepDone.promise;
        if (failure !== undefined) throw failure;
        turnResults = deferred();
        stepDone = deferred();
        const next = stepInput(await request.prepareStep());
        startModelCall();
        return {
          instructions: systemInstructions(next.system, options.cache),
          messages: next.messages,
          ...(next.providerOptions ? { providerOptions: next.providerOptions } : {}),
        };
      },
      onLanguageModelCallEnd: async (event) => {
        clearTimeout(modelCallTimer);
        const calls = event.content.flatMap((part) => (part.type === 'tool-call' ? [part] : []));
        const text = event.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
        try {
          const toolCalls = readToolCalls(calls);
          const asks = await Promise.all(toolCalls.map((call) => request.needsApproval(call)));
          const awaitingApproval = new Set(toolCalls.filter((_call, index) => asks[index]).map((call) => call.id));
          const outcome = await request.handleTurn({ text, toolCalls, awaitingApproval });
          stopAfterTurn = !outcome.continueLoop || awaitingApproval.size > 0;
          turnResults.resolve(outcome.toolResults);
        } catch (error) {
          stopAfterTurn = true;
          fail(error);
        }
      },
      onStepFinish: (step) => {
        const turn = readTurn(step.response.messages, turnTag);
        if (turn && step.toolCalls.length > 0) request.storeTurnContent(turn);
        stepDone.resolve();
      },
    });
    approvalRequests = await drain(result.fullStream as AsyncIterable<StreamPart>, request.onTextDelta);
  } finally {
    clearTimeout(modelCallTimer);
    // A tool call still waiting (the stream failed or was stopped) gets no result.
    turnResults.reject(new Error('The tool loop ended.'));
  }
  if (failure !== undefined) throw failure;
  return { approvalRequests };
};

export type AiSdkChat = ReturnType<typeof createAiSdkChat>;

export const createAiSdkChat = (options: AiSdkChatOptions) => ({
  runToolLoop: (request: ToolLoopRequest): Promise<ToolLoopResult> => runToolLoop(options, request),

  async chat(messages: ChatMessage[], systemContext?: string): Promise<string> {
    const result = await generateText({
      ...callBase(options, joinSystem(systemContext, messages), false),
      messages: toModelMessages(messages, options.turnTag, options.cache),
    });
    return result.text;
  },

  async chatObject(messages: ChatMessage[], output: StructuredOutputSpec, systemContext?: string): Promise<unknown> {
    const result = await generateText({
      ...callBase(options, joinSystem(systemContext, messages), false),
      messages: toModelMessages(messages, options.turnTag, options.cache),
      output: Output.object({
        schema: jsonSchema(output.jsonSchema as Parameters<typeof jsonSchema>[0]),
        name: output.name,
      }),
    });
    return result.output;
  },

  async streamChat(messages: ChatMessage[], systemContext: string | undefined, onDelta: ChatStreamHandler): Promise<string> {
    const result = streamText({
      ...callBase(options, joinSystem(systemContext, messages), false),
      messages: toModelMessages(messages, options.turnTag, options.cache),
    });
    await drain(result.fullStream, onDelta);
    return result.text;
  },

  async chatWithTools(
    messages: ChatWithToolsMessage[],
    tools: ToolDefinition[],
    systemContext?: string,
  ): Promise<ChatWithToolsResult> {
    const result = await generateText({
      ...callBase(options, joinSystem(systemContext, messages), tools.length > 0),
      messages: toModelMessages(messages, options.turnTag, options.cache),
      tools: toToolSet(tools),
    });
    return withTurn(result.text, readToolCalls(result.toolCalls), readTurn(result.response.messages, options.turnTag));
  },

  async chatWithToolsStream(
    messages: ChatWithToolsMessage[],
    tools: ToolDefinition[],
    systemContext: string | undefined,
    onTextDelta: ChatStreamHandler,
  ): Promise<ChatWithToolsResult> {
    const result = streamText({
      ...callBase(options, joinSystem(systemContext, messages), tools.length > 0),
      messages: toModelMessages(messages, options.turnTag, options.cache),
      tools: toToolSet(tools),
    });
    await drain(result.fullStream, onTextDelta);
    const [text, toolCalls, response] = await Promise.all([result.text, result.toolCalls, result.response]);
    return withTurn(text, readToolCalls(toolCalls), readTurn(response.messages, options.turnTag));
  },
});
