import { z } from 'zod';
import type { ChatMessage, IAiProvider } from '../../../../core/ai/IAiProvider';
import { aiManager } from '../../../../core/ai/AiManager';
import { logger } from '../../../../core/logging/Logger';
import { isAiModelChatCapable } from '../../../../shared/api/contracts/ai/constants';
import type { AiStructuredOutputMode, ResolvedAiModelProfile } from '../../../../shared/api/contracts/ai/modelProfile';
import type { AiModelEntry, AiSettings } from '../../../../shared/api/contracts/ai/types';
import { resolveDraftTaskRoute, type DraftTaskId, type DraftTaskRoute } from './draftTasks';
import { resolveRuntimeModelProfile } from './modelProfileRuntime';
import { isAiBudgetExceededError, runWithAiUsageContext } from '../../../../core/ai/usage/aiUsageMeter';

/**
 * #31 A5 — the one helper every draft task uses to ask a model for its answer.
 *
 * With a schema, the model profile's `structuredOutput` decides how the answer is asked for:
 * - `native`: the provider's structured output (AI SDK `Output.object`) with the task's schema;
 * - `json-prompt`: the JSON Schema written into the system prompt, the reply parsed and validated;
 * - `none`: plain chat, as before (one call, no repair).
 * A `native` or `json-prompt` answer that fails the schema gets up to `repairRounds` repair calls
 * that quote the validation errors. Without a schema the task is plain text.
 *
 * Hybrid routing (`resolveDraftTaskRoute`): a task routed to the local model that still fails
 * (an error, or an answer that fails its schema after the repair rounds) is asked once of the
 * default model; the fallback is logged and returned in `fellBack`.
 *
 * The answer comes back as text (`text`: the JSON text of a structured answer) so each task keeps
 * its own tolerant parser; `value` is the validated answer when there is one.
 */

export type DraftCompletionRequest<T> = {
  route: DraftTaskRoute;
  messages: ChatMessage[];
  system?: string;
  /** The answer's schema. Absent: a plain text task. */
  schema?: z.ZodType<T>;
  /** Short name of the answer (sent with the schema by some providers). */
  schemaName?: string;
  /**
   * A smaller schema sent to the model in place of `schema` when the full one is too large for a
   * prompt (the task's system prompt describes the inner shape); answers are still validated
   * against `schema`, and repair rounds quote its errors.
   */
  wireSchema?: z.ZodType;
  /** The JSON in a reply. Default: the first JSON object or array, code fences removed. */
  extractJson?: (raw: string) => unknown;
};

export type DraftCompletion<T> = {
  /** The reply text as the model gave it; for a `native` answer, its JSON text. */
  text: string;
  /** The answer when it passed its schema. */
  value?: T;
  /** False when the answer failed its schema on every attempt (or there was no schema check). */
  valid: boolean;
  /** Model that gave this answer. */
  modelId: string;
  mode: AiStructuredOutputMode;
  /** Model calls made, repair calls and the fallback included. */
  attempts: number;
  /** True when the routed local model failed and the default model answered. */
  fellBack: boolean;
  /** Validation errors of the last failed attempt. */
  errors?: string[];
};

export type DraftCompletionDeps = {
  getSettings: () => AiSettings | null;
  resolveModel: (modelId: string) => { entry: AiModelEntry; provider?: IAiProvider };
  resolveProfile: (settings: AiSettings | null, entry: AiModelEntry) => ResolvedAiModelProfile;
  /** One plain chat call (the same path every draft task used before). */
  chat: (messages: ChatMessage[], modelId: string, system?: string) => Promise<string>;
};

const defaultDeps = (): DraftCompletionDeps => ({
  getSettings: () => aiManager.getSettings(),
  resolveModel: (modelId) => aiManager.resolveModel(modelId),
  resolveProfile: resolveRuntimeModelProfile,
  chat: (messages, modelId, system) => aiManager.processChat(messages, modelId, system),
});

/** The first JSON object or array in a reply, with code fences and surrounding prose removed. */
export const extractJsonFromReply = (raw: string): unknown => {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? raw).trim();
  const objectStart = candidate.indexOf('{');
  const arrayStart = candidate.indexOf('[');
  const useArray = arrayStart >= 0 && (objectStart < 0 || arrayStart < objectStart);
  const start = useArray ? arrayStart : objectStart;
  const end = useArray ? candidate.lastIndexOf(']') : candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The reply has no JSON object.');
  return JSON.parse(candidate.slice(start, end + 1));
};

/** JSON Schema of a zod schema, for the prompt and for provider structured output. */
export const draftJsonSchema = (schema: z.ZodType): Record<string, unknown> => {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = json;
  return rest;
};

const formatIssues = (error: z.ZodError): string[] => error.issues.slice(0, 12).map((issue) => (
  `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`
));

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const schemaInstructions = (jsonSchema: Record<string, unknown>): string => [
  'Answer with one JSON value only (no prose, no code fences) that follows this JSON Schema:',
  JSON.stringify(jsonSchema),
].join('\n');

const repairMessage = (errors: string[]): string => [
  'Your answer did not match the required JSON Schema:',
  ...errors.map((line) => `- ${line}`),
  'Reply again with only the corrected JSON.',
].join('\n');

type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const validate = <T>(schema: z.ZodType<T>, candidate: unknown): Validation<T> => {
  const parsed = schema.safeParse(candidate);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, errors: formatIssues(parsed.error) };
};

/** One model: the first call and its repair rounds. Throws when a model call fails. */
const askModel = async <T>(
  request: DraftCompletionRequest<T>,
  modelId: string,
  deps: DraftCompletionDeps,
): Promise<DraftCompletion<T>> => {
  const settings = deps.getSettings();
  const { entry, provider } = deps.resolveModel(modelId);
  if (!isAiModelChatCapable(entry)) {
    throw new Error(`AI model "${entry.name}" (${entry.modelId}) does not support chat. Use a chat-capable model instead.`);
  }
  const profile = deps.resolveProfile(settings, entry);
  const base = { modelId: entry.id, fellBack: false };

  if (!request.schema) {
    const text = await deps.chat(request.messages, entry.id, request.system);
    return { ...base, text, valid: true, mode: 'none', attempts: 1 };
  }

  const schema = request.schema;
  const extract = request.extractJson ?? extractJsonFromReply;
  const parseReply = (raw: string): Validation<T> => {
    try {
      return validate(schema, extract(raw));
    } catch (error) {
      return { ok: false, errors: [errorText(error)] };
    }
  };

  let mode: AiStructuredOutputMode = profile.structuredOutput;
  const chatObject = provider?.chatObject?.bind(provider);
  if (mode === 'native' && !chatObject) mode = 'json-prompt';

  if (mode === 'none') {
    const text = await deps.chat(request.messages, entry.id, request.system);
    const checked = parseReply(text);
    return checked.ok
      ? { ...base, text, value: checked.value, valid: true, mode, attempts: 1 }
      : { ...base, text, valid: false, mode, attempts: 1, errors: checked.errors };
  }

  const jsonSchema = draftJsonSchema(request.wireSchema ?? schema);
  const conversation: ChatMessage[] = [...request.messages];
  const rounds = 1 + profile.repairRounds;
  let lastText = '';
  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= rounds; attempt += 1) {
    let checked: Validation<T>;
    if (mode === 'native') {
      try {
        const output = await chatObject!([...conversation], { name: request.schemaName ?? 'answer', jsonSchema }, request.system);
        lastText = JSON.stringify(output ?? null);
        checked = validate(schema, output);
      } catch (error) {
        // The provider found no JSON matching the schema in the reply: repaired like a bad answer.
        if (!isNoStructuredOutputError(error)) throw error;
        lastText = '';
        checked = { ok: false, errors: [errorText(error)] };
      }
    } else {
      const system = [request.system?.trim(), schemaInstructions(jsonSchema)].filter(Boolean).join('\n\n');
      lastText = await deps.chat([...conversation], entry.id, system);
      checked = parseReply(lastText);
    }
    if (checked.ok) {
      return { ...base, text: lastText, value: checked.value, valid: true, mode, attempts: attempt };
    }
    lastErrors = checked.errors;
    if (attempt < rounds) {
      if (lastText) conversation.push({ role: 'assistant', content: lastText });
      conversation.push({ role: 'user', content: repairMessage(lastErrors) });
    }
  }
  return { ...base, text: lastText, valid: false, mode, attempts: rounds, errors: lastErrors };
};

/** AI SDK errors for a reply without usable structured output (not a failed request). */
const isNoStructuredOutputError = (error: unknown): boolean => {
  const name = error instanceof Error ? error.name : '';
  return name === 'AI_NoObjectGeneratedError'
    || name === 'AI_NoOutputGeneratedError'
    || name === 'AI_JSONParseError'
    || name === 'AI_TypeValidationError';
};

/** #31 decision 28 — kind of work in the usage ledger: DB Enricher tasks are `enrichment`, the rest `draft:<task>`. */
export const draftTaskUsageKind = (task: string): string => (
  task.startsWith('db-enrichment') ? 'enrichment' : `draft:${task}`
);

export const completeDraftTask = async <T = unknown>(
  request: DraftCompletionRequest<T>,
  deps: DraftCompletionDeps = defaultDeps(),
): Promise<DraftCompletion<T>> => runWithAiUsageContext(
  { kind: draftTaskUsageKind(request.route.task) },
  () => completeDraftTaskMetered(request, deps),
);

const completeDraftTaskMetered = async <T = unknown>(
  request: DraftCompletionRequest<T>,
  deps: DraftCompletionDeps,
): Promise<DraftCompletion<T>> => {
  const { route } = request;
  if (!route.routedToLocal || !route.fallbackModelId) {
    return askModel(request, route.modelId, deps);
  }

  let localFailure: string;
  let localAttempts = 0;
  try {
    const local = await askModel(request, route.modelId, deps);
    if (local.valid) return local;
    localAttempts = local.attempts;
    localFailure = `answer failed its schema: ${(local.errors ?? []).join('; ')}`;
  } catch (error) {
    // A spent budget is not a local-model failure: no fallback.
    if (isAiBudgetExceededError(error)) throw error;
    localAttempts = 1;
    localFailure = errorText(error);
  }

  logger.warn('DraftTask', 'Local model failed a routed draft task; asking the default model once', {
    task: route.task,
    localModelId: route.modelId,
    fallbackModelId: route.fallbackModelId,
    reason: localFailure.slice(0, 500),
  });
  const fallback = await askModel(request, route.fallbackModelId, deps);
  return { ...fallback, attempts: fallback.attempts + localAttempts, fellBack: true };
};

/**
 * The route of a draft task: hybrid routing applies only when the model was an automatic choice
 * (`requestedModelId` empty).
 */
export const routeDraftTask = (
  task: DraftTaskId,
  modelId: string,
  requestedModelId?: string,
  settings: AiSettings | null = aiManager.getSettings(),
): DraftTaskRoute => resolveDraftTaskRoute(settings, task, {
  modelId,
  modelWasRequested: Boolean(requestedModelId?.trim()),
});
