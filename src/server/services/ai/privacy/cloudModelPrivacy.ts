import type { ToolResult } from '../../../../shared/api/contracts/ai/agentTypes';
import type { AiModelEntry, AiSettings } from '../../../../shared/api/contracts/ai/types';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { resolveModelRuntimeBaseUrl } from '../../../../shared/api/contracts/ai/validators';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

/**
 * #31 decisions 17 and 27 — privacy toward cloud models. One place that decides what a cloud
 * model may see of the app's data:
 *
 * - Values of personal columns never go unmasked to a cloud model, on any path: a column is
 *   personal when the semantic layer of an Edge model marks it (`semantic.columns[name].personal`)
 *   or when its name looks personal (national id, phone, email, address, birth date, bank
 *   account; English and Persian names).
 * - Local models (Ollama, or an OpenAI-compatible server on this machine or the local network)
 *   see everything: the data does not leave the organization.
 * - Sample rows that only give a model context go to cloud models only while the AI agent setting
 *   `sendSampleDataToCloudModels` is on (default on).
 *
 * Tool results reach the model through `createModelBoundToolResultGuard` (the agent loop calls it
 * for every tool result, so new tools are covered); prompts built outside the agent loop call
 * `maskPersonalValues` / `maskPersonalValuesInText` themselves.
 */

export type PersonalValueKind =
  | 'national_id'
  | 'passport'
  | 'phone'
  | 'email'
  | 'address'
  | 'birth_date'
  | 'bank_account'
  | 'personal';

/** What replaces a masked value. Nulls stay null; the kind tells the model what was there. */
export const maskedValueToken = (kind: PersonalValueKind): string => `«masked:${kind}»`;

/** Lower case, Arabic letters folded to Persian, and only letters and digits kept. */
export const normalizePersonalColumnName = (name: string): string => (
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064A\u0649]/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/[^\p{L}\p{N}]/gu, '')
);

/**
 * Checked in order on the normalized name; the first match names the kind. Persian and Arabic
 * names (e.g. national code, mobile, phone, address, postal code, birth date, IBAN, card number)
 * are written as `\u` escapes: production source stays English-only.
 */
const NAME_HEURISTICS: ReadonlyArray<readonly [PersonalValueKind, RegExp]> = [
  ['national_id', /nationalid|nationalcode|nationalno|nationalnumber|codemelli|codemeli|melicode|mellicode|ssn$|^ssn|socialsecurity|\u06A9\u062F\u0645\u0644\u06CC|\u0634\u0645\u0627\u0631\u0647\u0645\u0644\u06CC|\u0634\u0646\u0627\u0633\u0647\u0645\u0644\u06CC|\u0631\u0642\u0645\u0627\u0644\u0648\u0637\u0646\u06CC|\u0627\u0644\u0631\u0642\u0645\u0627\u0644\u0648\u0637\u0646\u06CC/],
  ['passport', /passport|\u06AF\u0630\u0631\u0646\u0627\u0645\u0647|\u067E\u0627\u0633\u067E\u0648\u0631\u062A|\u062C\u0648\u0627\u0632\u0627\u0644\u0633\u0641\u0631/],
  ['email', /email|^mail$|\u0627\u06CC\u0645\u06CC\u0644|\u067E\u0633\u062A\u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC\u06A9|\u0627\u0644\u0628\u0631\u06CC\u062F\u0627\u0644\u0627\u0644\u06A9\u062A\u0631\u0648\u0646\u06CC/],
  ['phone', /phone|mobile|cellular|^tel$|^tel\d|telephone|^fax$|faxnumber|\u0645\u0648\u0628\u0627\u06CC\u0644|\u062A\u0644\u0641\u0646|\u0634\u0645\u0627\u0631\u0647\u062A\u0645\u0627\u0633|\u0634\u0645\u0627\u0631\u0647\u0647\u0645\u0631\u0627\u0647|\u062A\u0644\u0641\u0646\u0647\u0645\u0631\u0627\u0647|^\u0647\u0645\u0631\u0627\u0647$|\u0647\u0627\u062A\u0641|\u062C\u0648\u0627\u0644|\u0627\u0644\u0645\u0648\u0628\u0627\u06CC\u0644/],
  ['address', /address|^addr$|^addr\d|postalcode|postcode|zipcode|\u0622\u062F\u0631\u0633|\u0646\u0634\u0627\u0646\u06CC|\u06A9\u062F\u067E\u0633\u062A\u06CC|\u0627\u0644\u0631\u0645\u0632\u0627\u0644\u0628\u0631\u06CC\u062F\u06CC/],
  ['birth_date', /birth|^dob$|\u062A\u0627\u0631\u06CC\u062E\u062A\u0648\u0644\u062F|\u062A\u0648\u0644\u062F|\u062A\u0627\u0631\u06CC\u062E\u0627\u0644\u0645\u06CC\u0644\u0627\u062F/],
  ['bank_account', /iban|shaba|sheba|cardnumber|cardno|creditcard|bankaccount|accountnumber|accountno|\u0634\u0628\u0627|\u0634\u0645\u0627\u0631\u0647\u06A9\u0627\u0631\u062A|\u0634\u0645\u0627\u0631\u0647\u062D\u0633\u0627\u0628|\u0631\u0642\u0645\u0627\u0644\u062D\u0633\u0627\u0628|\u0631\u0642\u0645\u0627\u0644\u0628\u0637\u0627\u0642\u0629/],
];

/** The kind of personal value a column holds, judged by its name alone; null when it looks harmless. */
// Technical addresses, not where a person lives.
const NOT_PERSONAL_NAME_PATTERN = /^(ip|mac|url|web|host|server|remote|local|base|callback|redirect)addr/;

export const personalKindOfName = (name: string): PersonalValueKind | null => {
  const normalized = normalizePersonalColumnName(name);
  if (!normalized || NOT_PERSONAL_NAME_PATTERN.test(normalized)) return null;
  for (const [kind, pattern] of NAME_HEURISTICS) {
    if (pattern.test(normalized)) return kind;
  }
  return null;
};

/** Which models' personal marks apply: a data source (optionally one table of it), one Edge model, or all. */
export type PersonalColumnScope = {
  dataSourceId?: string;
  /** Table or view name on the data source (case-insensitive). */
  objectName?: string;
  edgeModelId?: string;
};

/** Normalized names of the columns the semantic layer marks personal, within the scope. */
export const personalColumnsFromModels = (
  models: readonly EdgeModelDefinition[],
  scope: PersonalColumnScope = {},
): Set<string> => {
  const names = new Set<string>();
  for (const model of models) {
    if (scope.edgeModelId && model.id !== scope.edgeModelId) continue;
    if (scope.dataSourceId && model.dataSourceId !== scope.dataSourceId) continue;
    if (scope.objectName && model.objectName.toLowerCase() !== scope.objectName.toLowerCase()) continue;
    for (const [column, meaning] of Object.entries(model.semantic?.columns ?? {})) {
      if (meaning.personal) names.add(normalizePersonalColumnName(column));
    }
  }
  return names;
};

export type PersonalMaskContext = {
  /** Normalized names marked personal in the semantic layer. */
  personalColumns: ReadonlySet<string>;
};

export const EMPTY_PERSONAL_MASK_CONTEXT: PersonalMaskContext = { personalColumns: new Set() };

/** The mask context for a scope, from the Edge models the deps list (none when they cannot be read). */
export const personalMaskContextFor = (
  listModels: () => readonly EdgeModelDefinition[],
  scope: PersonalColumnScope = {},
): PersonalMaskContext => {
  let models: readonly EdgeModelDefinition[] = [];
  try {
    models = listModels();
  } catch {
    models = [];
  }
  return { personalColumns: personalColumnsFromModels(models, scope) };
};

/** Whether a column is personal: marked in the semantic layer of the scope, or by its name. */
export const isPersonalColumn = (name: string, context: PersonalMaskContext): boolean => (
  personalKindOfKey(name, context) !== null
);

/** Null when the key is not personal; otherwise the kind to show in the mask. */
export const personalKindOfKey = (key: string, context: PersonalMaskContext): PersonalValueKind | null => {
  const heuristic = personalKindOfName(key);
  if (heuristic) return heuristic;
  return context.personalColumns.has(normalizePersonalColumnName(key)) ? 'personal' : null;
};

const MAX_MASK_DEPTH = 24;

// A JSON key and its scalar value inside text (also a cut-off string at the end of a truncated text).
const JSON_KEY_VALUE_PATTERN = /"((?:[^"\\\n]|\\.){1,120})"(\s*:\s*)("(?:[^"\\]|\\.)*"?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

/** Masks personal values written as JSON inside text (`"phone": "0912…"`), e.g. a stringified result. */
export const maskPersonalValuesInText = (text: string, context: PersonalMaskContext): string => {
  if (!text.includes('"')) return text;
  return text.replace(JSON_KEY_VALUE_PATTERN, (match, key: string, separator: string) => {
    const kind = personalKindOfKey(key, context);
    return kind ? `"${key}"${separator}"${maskedValueToken(kind)}"` : match;
  });
};

const maskValue = (value: unknown, kind: PersonalValueKind): unknown => {
  if (value === null || value === undefined || value === '') return value;
  if (Array.isArray(value)) return value.map((item) => maskValue(item, kind));
  return maskedValueToken(kind);
};

const maskNode = (value: unknown, context: PersonalMaskContext, depth: number): unknown => {
  if (depth > MAX_MASK_DEPTH) return value;
  if (typeof value === 'string') return maskPersonalValuesInText(value, context);
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => maskNode(item, context, depth + 1));
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const kind = personalKindOfKey(key, context);
    output[key] = kind ? maskValue(item, kind) : maskNode(item, context, depth + 1);
  }
  return output;
};

/**
 * Returns a copy of the payload with the values of personal keys masked, at any depth, and
 * personal values written as JSON inside its strings masked too. The input is not changed.
 */
export const maskPersonalValues = <T>(payload: T, context: PersonalMaskContext): T => (
  maskNode(payload, context, 0) as T
);

// ── Local or cloud ─────────────────────────────────────────────────────────────────────────────

const PRIVATE_IPV4_PATTERN = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/;

/** True for this machine and the local network: loopback, private IPv4, `.local` / `.localhost`. */
export const isLocalNetworkUrl = (url: string | undefined): boolean => {
  if (!url?.trim()) return false;
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  return host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host === 'host.docker.internal'
    || host === '0.0.0.0'
    || host === '::1'
    || host.startsWith('fc') || host.startsWith('fd')
    || PRIVATE_IPV4_PATTERN.test(host);
};

const OLLAMA_DEFAULT_BASE_URL = 'http://localhost:11434';

/**
 * A model is local when it runs on this machine or the local network: an Ollama or
 * OpenAI-compatible model whose endpoint is local. Every other provider is a cloud service.
 */
export const isLocalAiModel = (entry: AiModelEntry, providerBaseUrl?: string): boolean => {
  if (entry.provider !== 'ollama' && entry.provider !== 'openai-compatible') return false;
  const baseUrl = resolveModelRuntimeBaseUrl(entry, providerBaseUrl ? { provider: entry.provider, baseUrl: providerBaseUrl } : undefined)
    ?? (entry.provider === 'ollama' ? OLLAMA_DEFAULT_BASE_URL : undefined);
  return isLocalNetworkUrl(baseUrl);
};

/** Whether the model with this id (default model when empty) is local. Unknown models count as cloud. */
export const isLocalAiModelId = (settings: AiSettings | null | undefined, modelId?: string): boolean => {
  if (!settings) return false;
  const id = modelId?.trim() || settings.defaultModelId;
  const entry = (settings.models ?? []).find((model) => model.id === id);
  if (!entry) return false;
  return isLocalAiModel(entry, (settings.providers ?? []).find((provider) => provider.provider === entry.provider)?.baseUrl);
};

/** The AI agent setting "Send sample data to cloud models" (default on). */
export const readSendSampleDataToCloudModels = (settings: AiSettings | null | undefined): boolean => (
  settings?.agent?.sendSampleDataToCloudModels
    ?? DEFAULT_AI_AGENT_SETTINGS.sendSampleDataToCloudModels
    ?? true
);

/** What one model may be sent: masking is needed for cloud models; samples follow the setting. */
export type ModelPrivacyPolicy = {
  local: boolean;
  /** Sample rows that only give context may be sent. */
  sampleDataAllowed: boolean;
};

export const resolveModelPrivacyPolicy = (settings: AiSettings | null | undefined, modelId?: string): ModelPrivacyPolicy => {
  const local = isLocalAiModelId(settings, modelId);
  return { local, sampleDataAllowed: local || readSendSampleDataToCloudModels(settings) };
};

// ── Tool results on their way to the model ─────────────────────────────────────────────────────

/**
 * Tools whose output is the app's source code, standards or repository state, never database
 * values: masking would only corrupt code the model reads and edits.
 */
export const TOOLS_WITHOUT_DATABASE_VALUES: ReadonlySet<string> = new Set([
  'read_file',
  'list_dir',
  'glob_files',
  'search_codebase',
  'get_repo_map',
  'get_feature_graph',
  'get_project_standards',
  'get_base_component_guide',
  'get_sandbox_reference',
  'git_status',
  'git_diff',
  'git_log',
  'git_show',
  'git_blame',
  'run_tests',
  'run_command',
  'verify_typecheck',
  'draft_file_patch',
  'draft_server_function',
  'draft_component_layout',
  'draft_dashboard_widget',
  'get_server_function',
  'list_server_functions',
]);

/** The data source a tool call reads, when its arguments name one. */
const scopeOfToolCall = (args: Record<string, unknown> | undefined): PersonalColumnScope => (
  typeof args?.dataSourceId === 'string' && args.dataSourceId.trim()
    ? { dataSourceId: args.dataSourceId.trim() }
    : {}
);

export type ToolResultPrivacyDeps = {
  /** Edge models with their semantic layer. */
  listModels: () => readonly EdgeModelDefinition[];
};

/**
 * The tool result as a cloud model may see it: personal values masked in `data`, `summary` and
 * `error`. A call that names a data source uses that data source's personal marks; any other call
 * uses the marks of every Edge model. The name heuristic applies everywhere.
 */
export const maskToolResultForCloudModel = (
  toolName: string,
  args: Record<string, unknown> | undefined,
  result: ToolResult,
  deps: ToolResultPrivacyDeps,
): ToolResult => {
  if (TOOLS_WITHOUT_DATABASE_VALUES.has(toolName)) return result;
  const context = personalMaskContextFor(deps.listModels, scopeOfToolCall(args));
  return {
    ...result,
    summary: maskPersonalValuesInText(result.summary, context),
    ...(result.error !== undefined ? { error: maskPersonalValuesInText(result.error, context) } : {}),
    ...(result.data !== undefined ? { data: maskPersonalValues(result.data, context) } : {}),
  };
};

export type ModelBoundToolResultGuard = (
  toolName: string,
  args: Record<string, unknown> | undefined,
  result: ToolResult,
) => ToolResult;

/** The guard the agent loop runs on every tool result before the model sees it. */
export const createModelBoundToolResultGuard = (
  policy: Pick<ModelPrivacyPolicy, 'local'>,
  deps: ToolResultPrivacyDeps,
): ModelBoundToolResultGuard => (
  policy.local
    ? (_toolName, _args, result) => result
    : (toolName, args, result) => maskToolResultForCloudModel(toolName, args, result, deps)
);

/**
 * A prompt block of record data built outside a tool call (the attached chat record, e.g. a Work
 * Item's input JSON): personal values written as JSON in it are masked for a cloud model.
 */
export const maskPromptBlockForModel = (
  block: string | undefined,
  settings: AiSettings | null | undefined,
  modelId: string | undefined,
  listModels: () => readonly EdgeModelDefinition[],
): string | undefined => (
  block && !resolveModelPrivacyPolicy(settings, modelId).local
    ? maskPersonalValuesInText(block, personalMaskContextFor(listModels))
    : block
);

/**
 * The text mask for a model that reads free text built from the run (e.g. the chat-history
 * summarizer): undefined for a local model, otherwise masking of personal values written as JSON.
 */
export const createCloudTextMask = (
  local: boolean,
  listModels: () => readonly EdgeModelDefinition[],
): ((text: string) => string) | undefined => (
  local ? undefined : (text) => maskPersonalValuesInText(text, personalMaskContextFor(listModels))
);
