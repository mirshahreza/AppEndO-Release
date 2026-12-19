import type { ToolCall } from '../../shared/api/contracts/ai/agentTypes';
import type { AiRemoteModelSummary } from '../../shared/api/contracts/ai/types';

/**
 * #31 — a media part of a user message, read from the File Store at the model boundary. The
 * provider sends it as an image or file part next to the text; it is never written into text.
 */
export type ChatMessageMedia = {
  kind: 'image' | 'file';
  mediaType: string;
  name: string;
  data: Uint8Array;
};

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** User turns only. */
  media?: ChatMessageMedia[];
}

/**
 * #31 — the provider's own record of a tool-calling assistant turn (reasoning with its encrypted
 * content or signature, text, tool calls with provider data such as Gemini thought signatures).
 * Sent back unchanged on the next request so the model keeps its chain of thought across tool
 * steps. Opaque outside the provider that made it: `provider` names it, any other ignores it.
 */
export type ProviderTurnContent = {
  provider: string;
  parts: unknown[];
};

export type ChatWithToolsMessage = ChatMessage | {
  role: 'tool';
  content: string;
  toolCallId: string;
  name?: string;
} | {
  role: 'assistant';
  content: string;
  toolCalls?: ToolCall[];
  providerContent?: ProviderTurnContent;
};

export type ToolDefinition = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type ChatWithToolsResult = {
  text?: string;
  toolCalls?: ToolCall[];
  providerContent?: ProviderTurnContent;
};

export type ChatStreamHandler = (delta: string) => void;

/**
 * #31 Phase 1 — one tool loop run by the provider (the AI SDK runs the steps). The orchestrator
 * stays the owner of the conversation: before every model call it hands over the system prompt
 * and messages to send, and once a model call has ended it gets the whole turn, runs its tool
 * calls through its own gates, and returns their results. No tool result reaches the model before
 * that, so a turn's tool calls are still judged together.
 */
export type ToolLoopTurn = {
  text: string;
  toolCalls: ToolCall[];
  /**
   * #31 — ids of this turn's tool calls that wait for the user's approval. They get no result now:
   * the loop stops after this turn with a signed approval request for each (`ToolLoopResult`).
   */
  awaitingApproval: ReadonlySet<string>;
};

/** #31 — a tool call the user approved, sent back so the AI SDK checks its signature and runs it. */
export type ToolLoopApprovalResponse = {
  approvalId: string;
  call: ToolCall;
};

export type ToolLoopStepInput = {
  messages: ChatWithToolsMessage[];
  systemContext: string;
  /** Approved calls of the paused turn that have no result yet; they run before this step's model call. */
  approvalResponses?: ToolLoopApprovalResponse[];
};

export type ToolLoopTurnOutcome = {
  /** The content of each tool result, by tool call id. */
  toolResults: ReadonlyMap<string, string>;
  /** False ends the loop after this turn. */
  continueLoop: boolean;
};

/** #31 — one approval request the loop stopped for; `signature` binds it to its tool call. */
export type ToolLoopApprovalRequest = {
  approvalId: string;
  toolCallId: string;
  signature?: string;
};

export type ToolLoopResult = {
  /** Set when the loop stopped for the user's approval. */
  approvalRequests: ToolLoopApprovalRequest[];
};

export type ToolLoopRequest = {
  tools: ToolDefinition[];
  /** Called before every model call. An error thrown here ends the loop with that error. */
  prepareStep(): Promise<ToolLoopStepInput>;
  /**
   * #31 — asked once per tool call, before it runs: true when it needs the user's approval. Its
   * answer is kept for the call id, so the AI SDK and `handleTurn` see the same answer.
   */
  needsApproval(call: ToolCall): Promise<boolean>;
  /** Called once per model call, after it has ended and before any tool result is sent. */
  handleTurn(turn: ToolLoopTurn): Promise<ToolLoopTurnOutcome>;
  /** #31 — runs one approved call (its signature already checked) and returns its result content. */
  runApprovedCall(call: ToolCall): Promise<string>;
  /** The provider's record of a tool turn, for the assistant message `handleTurn` stored. */
  storeTurnContent(content: ProviderTurnContent): void;
  onTextDelta?: ChatStreamHandler;
};

/** #31 A5 — the JSON schema a structured answer must follow. */
export type StructuredOutputSpec = {
  /** Short name of the output (some providers send it with the schema). */
  name: string;
  jsonSchema: Record<string, unknown>;
};

export interface IAiProvider {
  getProviderName(): string;
  chat(messages: ChatMessage[], systemContext?: string): Promise<string>;
  streamChat?(messages: ChatMessage[], systemContext: string | undefined, onDelta: ChatStreamHandler): Promise<string>;
  /**
   * #31 A5 — one answer constrained to a JSON schema by the provider's structured output (the
   * model profile's `native` mode). Returns the parsed JSON; the caller validates it. Throws when
   * the model gives no JSON. Providers without structured output omit this.
   */
  chatObject?(messages: ChatMessage[], output: StructuredOutputSpec, systemContext?: string): Promise<unknown>;
  chatWithTools?(
    messages: ChatWithToolsMessage[],
    tools: ToolDefinition[],
    systemContext?: string,
  ): Promise<ChatWithToolsResult>;
  /**
   * Streaming variant of `chatWithTools`: text deltas are pushed to `onTextDelta` as they
   * arrive; the resolved result is identical in shape to `chatWithTools`. Providers without
   * true token streaming simply omit this and callers fall back to `chatWithTools`.
   */
  chatWithToolsStream?(
    messages: ChatWithToolsMessage[],
    tools: ToolDefinition[],
    systemContext: string | undefined,
    onTextDelta: ChatStreamHandler,
  ): Promise<ChatWithToolsResult>;
  /** #31 — runs a whole tool loop; see `ToolLoopRequest`. */
  runToolLoop?(request: ToolLoopRequest): Promise<ToolLoopResult>;
  testConnection?(): Promise<string>;
  /** List models the provider's API currently exposes (e.g. GET /models), when supported. */
  listRemoteModels?(): Promise<AiRemoteModelSummary[]>;
  /**
   * Compute embedding vectors for a batch of texts (workspace vector search). One vector
   * per input, same order. Providers without an embeddings endpoint omit this.
   */
  embedTexts?(texts: string[]): Promise<number[][]>;
}

export type { ToolCall };
