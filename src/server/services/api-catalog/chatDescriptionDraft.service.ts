import type { ChatMessage } from '../../../core/ai/IAiProvider';
import { aiManager } from '../../../core/ai/AiManager';
import {
  emptyChatDescription,
  type ChatDescription,
  type DraftChatDescriptionResponse,
} from '../../../shared/api/contracts/api-catalog/chatDescription';
import {
  defaultEdgeApiAccessControl,
  defaultEdgeApiRuntimeSettings,
  edgeApiOperationSchema,
  type EdgeApiDefinition,
  type EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import { enrichEdgeApiOperationsFromModel } from '../../../shared/lib/edgeApiOperations';
import { HttpError } from '../../errors/HttpError';
import { getEdgeModelById } from '../data-api/edgeModelStore';
import { resolveFieldAssistChatModelId } from '../ai/fieldAssistModelResolver';
import { z } from 'zod';
import { completeDraftTask, routeDraftTask } from '../ai/localModels/structuredDraft';
import { dataApiEndpointOperationParts, serverFunctionOperationPartsFromItem } from './runtimeDescriptionCheck';
import { chatDescriptionProblems, chatDescriptionTarget, type RuntimeOperationParts } from './runtimeOperations';

/**
 * #31 Phase 2 (decision 13) — POST /api/api-catalog/draft-description. The assistant drafts the
 * chat description of an API the builder is editing (a Server Function, or one Data API endpoint):
 * the operation is derived as the runtime catalog would derive it, the configured chat model writes
 * the description as JSON, and the description bar checks it. Nothing is saved; the builder reviews,
 * edits and saves it with the API.
 */

const MAX_CODE_CHARS = 12_000;
const MAX_TEXT_CHARS = 600;
const MAX_EXAMPLES = 6;

const DRAFT_SYSTEM = `You describe one HTTP API so that a chat assistant can match it to what a user asks, in Persian, English or Arabic.
You get a JSON snapshot of the API: method, path, kind, input fields (with a generated description each), output fields, risk, and sometimes its source code and the builder's current description.

Reply with a single JSON object only, no markdown fences:
{"summary":"","purpose":"","title":{"en":"","fa":"","ar":""},"examples":{"en":[],"fa":[],"ar":[]},"fields":{},"outputFields":{}}

Rules:
- summary: ONE English sentence saying what the API does, ending with a period.
- purpose: English, one or two sentences: when to use it, and when not to.
- title: a short name of the action in English (en), Persian (fa) and Arabic (ar), e.g. "Create customer".
- examples: 3 to 5 requests a user would type in chat for each language; Persian ones written as an Iranian user types them.
- fields: an English description of EVERY input field, by its exact name: meaning, unit and format.
- outputFields: an English description of EVERY output field, by its exact name. When the snapshot lists no output fields for a GET API, name the fields its response returns (read them in the code) and describe each.
- English texts contain no Persian or Arabic letters.
- When the snapshot has a current description, keep what is right in it and complete or correct the rest.`;

/** #31 A5 — the answer's schema (structured output and repair rounds). */
const languageTexts = <T extends z.ZodType>(item: T) => z.object({ en: item, fa: item, ar: item });
export const draftedChatDescriptionSchema = z.object({
  summary: z.string().min(1),
  purpose: z.string().min(1),
  title: languageTexts(z.string().min(1)),
  examples: languageTexts(z.array(z.string())),
  fields: z.record(z.string(), z.string()).optional(),
  outputFields: z.record(z.string(), z.string()).optional(),
});

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const clip = (value: unknown, max = MAX_TEXT_CHARS): string => (typeof value === 'string' ? value.replace(/\0/g, '').trim().slice(0, max) : '');

const exampleList = (value: unknown): string[] => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split('\n') : [];
  return items.map((item) => clip(item)).filter(Boolean).slice(0, MAX_EXAMPLES);
};

const FIELD_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const MAX_NAMED_OUTPUT_FIELDS = 30;

/** Texts for the given names; with no names (an output the code scan did not find), any field names. */
const fieldTexts = (value: unknown, names: readonly string[] | null): Record<string, string> | undefined => {
  if (!isRecord(value)) return undefined;
  const texts: Record<string, string> = {};
  const candidates = names ?? Object.keys(value).filter((name) => FIELD_NAME_PATTERN.test(name)).slice(0, MAX_NAMED_OUTPUT_FIELDS);
  for (const name of candidates) {
    const text = clip(value[name]);
    if (text) texts[name] = text;
  }
  return Object.keys(texts).length > 0 ? texts : undefined;
};

const extractJsonObject = (raw: string): string | null => {
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fence?.[1] ?? raw).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  return start >= 0 && end > start ? candidate.slice(start, end + 1) : null;
};

/** The model's reply as a chat description; fields it names that the API does not have are dropped. */
export const parseDraftedChatDescription = (
  raw: string,
  target: { inputFields: readonly string[]; outputFields: readonly string[]; readsOutput?: boolean },
): ChatDescription => {
  const json = extractJsonObject(raw);
  let parsed: unknown = null;
  if (json) {
    try {
      parsed = JSON.parse(json);
    } catch {
      parsed = null;
    }
  }
  if (!isRecord(parsed)) return emptyChatDescription();
  const title = isRecord(parsed.title) ? parsed.title : {};
  const examples = isRecord(parsed.examples) ? parsed.examples : {};
  const fields = fieldTexts(parsed.fields, target.inputFields);
  const outputFields = fieldTexts(parsed.outputFields, target.outputFields.length > 0 || !target.readsOutput ? target.outputFields : null);
  return {
    summary: clip(parsed.summary),
    purpose: clip(parsed.purpose),
    title: { en: clip(title.en, 120), fa: clip(title.fa, 120), ar: clip(title.ar, 120) },
    examples: { en: exampleList(examples.en), fa: exampleList(examples.fa), ar: exampleList(examples.ar) },
    ...(fields ? { fields } : {}),
    ...(outputFields ? { outputFields } : {}),
  };
};

type DraftSubject = { parts: RuntimeOperationParts; context: JsonRecord };

const serverFunctionSubject = (body: JsonRecord): DraftSubject => {
  const item = isRecord(body.item) ? body.item : null;
  if (!item) throw new HttpError(400, 'item is required.');
  const parts = serverFunctionOperationPartsFromItem(item);
  if (!parts) throw new HttpError(400, 'This function is not an API the assistant can call.');
  return {
    parts,
    context: {
      name: clip(item.name, 200),
      code: typeof item.code === 'string' ? item.code.slice(0, MAX_CODE_CHARS) : '',
    },
  };
};

const draftDefinition = (body: JsonRecord, model: EdgeModelDefinition, operation: EdgeApiDefinition['operations'][number]): EdgeApiDefinition => ({
  id: 'draft',
  edgeModelId: model.id,
  key: clip(body.key, 200) || model.objectName,
  label: clip(body.label, 200) || model.objectName,
  basePath: operation.pathPattern,
  operations: [operation],
  accessControl: defaultEdgeApiAccessControl(),
  openapi: { tags: [] },
  publishedAt: null,
  version: 1,
  runtime: defaultEdgeApiRuntimeSettings(),
});

const dataApiSubject = (body: JsonRecord): DraftSubject => {
  const model = typeof body.edgeModelId === 'string' ? getEdgeModelById(body.edgeModelId) : null;
  if (!model) throw new HttpError(400, 'edgeModelId does not name a Data API model.');
  const parsedOperation = edgeApiOperationSchema.safeParse(body.operation);
  if (!parsedOperation.success) throw new HttpError(400, 'operation is not a Data API operation.');
  const [operation] = enrichEdgeApiOperationsFromModel([parsedOperation.data], model);
  const definition = draftDefinition(body, model, operation!);
  const parts = dataApiEndpointOperationParts(definition, operation!, model);
  if (!parts) throw new HttpError(400, 'This endpoint kind is not an API the assistant can call.');
  return { parts, context: { kind: operation!.kind, label: definition.label, table: model.objectName } };
};

export type ChatDescriptionDraftDeps = {
  /** Sends one prompt to the configured chat model and returns its reply. */
  complete: (system: string, messages: ChatMessage[]) => Promise<string>;
};

const defaultDeps = (): ChatDescriptionDraftDeps => ({
  complete: async (system, messages) => {
    const settings = aiManager.getSettings();
    if (!settings?.enabled) throw new HttpError(503, 'AI is disabled in platform settings.');
    const modelId = resolveFieldAssistChatModelId(settings);
    if (!modelId) throw new HttpError(400, 'No chat-capable AI model is configured.');
    const completion = await completeDraftTask({
      route: routeDraftTask('api-chat-description', modelId, undefined, settings),
      messages,
      system,
      schema: draftedChatDescriptionSchema,
      schemaName: 'chat_description',
    });
    return completion.text;
  },
});

export const draftChatDescription = async (
  rawBody: unknown,
  deps: ChatDescriptionDraftDeps = defaultDeps(),
): Promise<DraftChatDescriptionResponse> => {
  const body = isRecord(rawBody) ? rawBody : {};
  const subject = body.kind === 'server-function'
    ? serverFunctionSubject(body)
    : body.kind === 'data-api'
      ? dataApiSubject(body)
      : null;
  if (!subject) throw new HttpError(400, 'kind must be "server-function" or "data-api".');

  const { skeleton, chatDescription } = subject.parts;
  const target = chatDescriptionTarget(skeleton);
  const snapshot = {
    ...subject.context,
    method: target.method,
    path: target.path,
    risk: skeleton.risk,
    inputFields: Object.fromEntries(Object.entries(skeleton.input.properties).map(([name, property]) => [
      name,
      { type: property.type, generatedDescription: property.description, required: skeleton.input.required?.includes(name) ?? false },
    ])),
    outputFields: target.outputFields,
    ...(chatDescription ? { currentDescription: chatDescription } : {}),
  };
  const reply = await deps.complete(DRAFT_SYSTEM, [{
    role: 'user',
    content: ['API snapshot:', '```json', JSON.stringify(snapshot, null, 2), '```'].join('\n'),
  }]);
  const description = parseDraftedChatDescription(reply, { ...target, readsOutput: skeleton.risk === 'read' });
  return { description, problems: chatDescriptionProblems(skeleton, description), target };
};
