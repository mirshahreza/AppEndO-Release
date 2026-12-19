import type { AiSettings } from '../../../../shared/api/contracts/ai/types';
import { isAiModelChatCapable } from '../../../../shared/api/contracts/ai/constants';

/**
 * #31 A5 — the assistant's declarative draft tasks, in one list. Each task asks a chat model for
 * one answer (no tools, no agent loop); `simple` tasks may go to a local model when the AI agent
 * setting "Route simple tasks to a local model" is on (hybrid routing). Coding drafts and long
 * workflow drafts stay on the default model, and so do agent runs and anything with tools (they
 * never pass through here).
 */
export const DRAFT_TASKS = {
  /** API chat description draft (Server Functions and Data API). */
  'api-chat-description': { simple: true },
  /** Field assist: rewrite, summarize, translate, autocomplete and nearby-field suggestions. */
  'field-assist-text': { simple: true },
  /** Field assist: fields extracted from a text or a pasted source. */
  'field-assist-extract': { simple: true },
  /** Field assist: semantic validation of a field value. */
  'field-assist-semantic-validation': { simple: true },
  /** DB Enricher: table purpose and column meanings (labels). */
  'db-enrichment-labels': { simple: true },
  /** DB Enricher: draft answer to an open question. */
  'db-enrichment-question-draft': { simple: true },
  /** Feedback inbox: translation of a ticket and its conversation. */
  'feedback-translation': { simple: true },
  /** Feedback inbox: clean work text from a ticket. */
  'feedback-work-text': { simple: true },
  /** Feedback inbox: triage (subject and similar tickets). */
  'feedback-triage': { simple: true },
  /** Workflow Designer: draft operations from a short request with no earlier turns. */
  'workflow-draft-short': { simple: true },
  /** Workflow Designer: draft operations from a long request or a conversation. */
  'workflow-draft': { simple: false },
  /** Server Function source draft (coding). */
  'server-function-draft': { simple: false },
  /** Client Component layout draft (coding). */
  'client-component-draft': { simple: false },
  /** SQL Console statement draft (coding). */
  'sql-console-draft': { simple: false },
} as const satisfies Record<string, { simple: boolean }>;

export type DraftTaskId = keyof typeof DRAFT_TASKS;

export const SIMPLE_DRAFT_TASKS: ReadonlySet<DraftTaskId> = new Set(
  (Object.keys(DRAFT_TASKS) as DraftTaskId[]).filter((task) => DRAFT_TASKS[task].simple),
);

/** A workflow request at most this long, with no earlier turns, is a short (simple) request. */
export const WORKFLOW_DRAFT_SHORT_REQUEST_MAX_CHARS = 280;

export const workflowDraftTaskFor = (prompt: string, historyTurns: number): DraftTaskId => (
  historyTurns === 0 && prompt.trim().length <= WORKFLOW_DRAFT_SHORT_REQUEST_MAX_CHARS
    ? 'workflow-draft-short'
    : 'workflow-draft'
);

/** Which model answers a draft task. */
export type DraftTaskRoute = {
  task: DraftTaskId;
  /** Model asked first. */
  modelId: string;
  /** True when hybrid routing sent the task to the local model. */
  routedToLocal: boolean;
  /** Model asked once when the local model fails (the model the task would have used). */
  fallbackModelId?: string;
  /**
   * Model whose privacy rules the prompt must follow: the fallback model when routed, because
   * the same prompt may go to it.
   */
  privacyModelId: string;
};

/**
 * Hybrid routing. A simple task whose model was an automatic choice goes to the chosen local
 * model while the setting is on and that model is enabled and chat-capable; a model the user
 * picked is always kept.
 */
export const resolveDraftTaskRoute = (
  settings: AiSettings | null | undefined,
  task: DraftTaskId,
  input: { modelId: string; modelWasRequested: boolean },
): DraftTaskRoute => {
  const direct: DraftTaskRoute = { task, modelId: input.modelId, routedToLocal: false, privacyModelId: input.modelId };
  if (input.modelWasRequested || !SIMPLE_DRAFT_TASKS.has(task)) return direct;
  if (!settings?.agent?.routeSimpleTasksToLocalModel) return direct;
  const localId = settings.agent.simpleTaskLocalModelId?.trim();
  if (!localId || localId === input.modelId) return direct;
  const local = (settings.models ?? []).find((model) => model.id === localId);
  if (!local?.enabled || !isAiModelChatCapable(local)) return direct;
  return {
    task,
    modelId: localId,
    routedToLocal: true,
    fallbackModelId: input.modelId,
    privacyModelId: input.modelId,
  };
};
