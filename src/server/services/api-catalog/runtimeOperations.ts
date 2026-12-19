import {
  OPERATION_HTTP_METHODS,
  RUNTIME_CATALOG_ID,
  type OperationHttpMethod,
  type OperationInputSchema,
  type OperationJsonSchemaProperty,
  type OperationRisk,
  type OperationTag,
} from '../../../shared/api/contracts/api-catalog/types';
import {
  emptyChatDescription,
  parseChatDescription,
  type ChatDescription,
  type ChatDescriptionTarget,
  type DescriptionProblem,
} from '../../../shared/api/contracts/api-catalog/chatDescription';
import {
  edgeModelSemanticColumnText,
  edgeModelSemanticSearchTerms,
  type EdgeApiDefinition,
  type EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import type { ServerFunctionMetadataJson } from '../../../shared/api/contracts/server-functions/types';
import { resolveDefaultDataApiRequiredFields } from '../../../shared/lib/edgeApiOperations';
import { getManagedFunctionIndexUpdatedAt } from '../../../core/functions/FunctionFileStore';
import { listManagedFunctionRouteRows } from '../../domain/functions/functionRepository';
import { getEdgeApiDefinitionById } from '../data-api/edgeApiStore';
import { getEdgeModelById } from '../data-api/edgeModelStore';
import { operationRegistry, routeParamNames, type OperationDefinition, type OperationRegistry } from './operationRegistry';
import { takeRuntimeOperationsDirty } from './runtimeOperationsFreshness';
import { checkDescriptionBar } from './descriptionBar';

/**
 * #31 Phase 2 — APIs made at runtime become API catalog operations, so EndO finds them with
 * find_operations and runs them with run_operation as the user. One source covers both kinds: the
 * managed-function store (published Data API endpoints and Server Functions). Per-user access is the
 * functions' own access control, already applied by route access (`routeAccess.ts`).
 *
 * Decision 13 — an API is an operation only with the chat description its builder stored with it
 * (`metadataJson.chatDescription` of a Server Function, `chatDescription` of a Data API endpoint,
 * copied into the published function's metadata). Without one it stays invisible: EndO cannot
 * match it to what the user asks. The builders refuse to save one that fails the description bar.
 */

/** The managed-function columns this module reads. */
export type RuntimeFunctionRow = {
  id: string;
  name: string;
  folder: string;
  method: string;
  path: string;
  engine_type: 'SANDBOX_JS' | 'DATA_API';
  metadata_json: string | Record<string, unknown> | null;
};

export type RuntimeOperationLookups = {
  definitionById: (id: string) => Pick<EdgeApiDefinition, 'key' | 'label'> | null;
  modelById: (id: string) => EdgeModelDefinition | null;
};

type DataApiKind = 'list' | 'getOne' | 'create' | 'update' | 'patch' | 'delete' | 'lookup';

type DataApiFunctionMetadata = {
  origin: 'data-api';
  edgeApiDefinitionId?: string;
  edgeApiOperationId?: string;
  edgeModelId?: string;
  operation?: {
    kind?: string;
    method?: string;
    pathPattern?: string;
    query?: {
      allowFilter?: boolean;
      allowSort?: boolean;
      maxPageSize?: number;
      countMode?: 'exact' | 'none';
    };
    fields?: { read?: string[]; write?: string[]; required?: string[] };
    chatDescription?: unknown;
  };
  model?: { objectName?: string; columns?: Array<{ field: string; name: string }> };
  derived?: { docHints?: { validationFields?: string[]; outputFields?: string[] } };
};

const DATA_API_KINDS: ReadonlySet<string> = new Set<DataApiKind>(['list', 'getOne', 'create', 'update', 'patch', 'delete', 'lookup']);

/** Routines and pivots take inputs a flat schema cannot describe; they stay out of the catalog. */
const isDataApiKind = (value: unknown): value is DataApiKind => (
  typeof value === 'string' && DATA_API_KINDS.has(value)
);

const WRITE_KINDS: ReadonlySet<DataApiKind> = new Set(['create', 'update', 'patch']);
const LIST_KINDS: ReadonlySet<DataApiKind> = new Set(['list', 'lookup']);

const ARGUMENT_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const sanitizeSegment = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');

/** `[A-Za-z0-9_-]` segments joined by `.` (the shape quota patterns accept). */
export const runtimeOperationId = (prefix: string, ...parts: string[]): string => (
  [prefix, ...parts.flatMap((part) => part.split(/[/.\\]+/))]
    .map(sanitizeSegment)
    .filter((segment) => segment.length > 0)
    .join('.')
);

const parseMetadata = (value: RuntimeFunctionRow['metadata_json']): Record<string, unknown> | null => {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
};

const toMethod = (value: string | undefined): OperationHttpMethod | null => {
  const upper = String(value ?? '').toUpperCase();
  return (OPERATION_HTTP_METHODS as readonly string[]).includes(upper) ? upper as OperationHttpMethod : null;
};

const riskOf = (method: OperationHttpMethod, nonReadRisk: OperationRisk): { risk: OperationRisk; tags?: OperationTag[] } => {
  if (method === 'GET') return { risk: 'read', tags: ['idempotent'] };
  if (method === 'DELETE') return { risk: 'sensitive', tags: ['destructive'] };
  return { risk: nonReadRisk };
};

const jsonTypeOfColumn = (column: EdgeModelDefinition['columns'][number] | undefined): OperationJsonSchemaProperty['type'] => {
  const type = `${column?.sequelizeType ?? ''} ${column?.dataType ?? ''}`.toUpperCase();
  if (/BOOL|\bBIT\b/.test(type)) return 'boolean';
  if (/INT/.test(type)) return 'integer';
  if (/DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|MONEY/.test(type)) return 'number';
  return 'string';
};

const unique = (values: readonly string[]): string[] => [...new Set(values)];

const baseOperation = (id: string) => ({
  id,
  catalogId: RUNTIME_CATALOG_ID,
  titleKey: `apiCatalog.ops.${id}.title`,
  examplesKey: `apiCatalog.ops.${id}.examples`,
});

/**
 * The operation an API would be, before its chat description: routes, input (with generated field
 * descriptions), output and risk. Summary and purpose are empty; `describeRuntimeOperation` fills them.
 */
export type RuntimeOperationParts = {
  skeleton: OperationDefinition;
  chatDescription: ChatDescription | null;
};

const dataApiOperation = (
  row: RuntimeFunctionRow,
  metadata: DataApiFunctionMetadata,
  lookups: RuntimeOperationLookups,
): RuntimeOperationParts | null => {
  const operation = metadata.operation;
  const kind = operation?.kind;
  if (!isDataApiKind(kind)) return null;
  const method = toMethod(row.method);
  if (!method || !row.path) return null;
  const definition = metadata.edgeApiDefinitionId ? lookups.definitionById(metadata.edgeApiDefinitionId) : null;
  if (!definition) return null;
  const model = metadata.edgeModelId ? lookups.modelById(metadata.edgeModelId) : null;
  const label = definition.label.trim() || metadata.model?.objectName || definition.key;
  const id = runtimeOperationId('data', definition.key, metadata.edgeApiOperationId ?? kind);

  const columns = model?.columns ?? [];
  const columnOf = (name: string) => {
    const lower = name.toLowerCase();
    return columns.find((column) => column.field.toLowerCase() === lower || column.name.toLowerCase() === lower);
  };
  const primaryKeys = columns.filter((column) => column.isPrimaryKey);
  // Decision 16 — a field the chat description leaves out is described by its column's meaning.
  const fieldText = (field: string): string => {
    const column = columnOf(field);
    return edgeModelSemanticColumnText(column ? model?.semantic?.columns?.[column.name] : undefined)
      ?? `Value of the ${field} column.`;
  };
  const searchTerms = edgeModelSemanticSearchTerms(model?.semantic);

  const properties: Record<string, OperationJsonSchemaProperty> = {};
  const required: string[] = [];
  const pathParams = routeParamNames(row.path);
  for (const name of pathParams) {
    const column = columnOf(name) ?? (pathParams.length === 1 && primaryKeys.length === 1 ? primaryKeys[0] : undefined);
    properties[name] = { type: jsonTypeOfColumn(column), description: `Key of the ${label} record (the ${name} path parameter).` };
    required.push(name);
  }

  if (WRITE_KINDS.has(kind)) {
    const writeFields = operation?.fields?.write?.length
      ? operation.fields.write
      : (metadata.derived?.docHints?.validationFields ?? []);
    const requiredFields = new Set(kind === 'patch'
      ? []
      : (operation?.fields?.required?.length ? operation.fields.required : (model ? resolveDefaultDataApiRequiredFields(model) : [])));
    for (const field of unique(writeFields)) {
      if (!ARGUMENT_NAME_PATTERN.test(field) || Object.hasOwn(properties, field)) continue;
      properties[field] = { type: jsonTypeOfColumn(columnOf(field)), description: fieldText(field) };
      if (requiredFields.has(field)) required.push(field);
    }
  }

  if (LIST_KINDS.has(kind)) {
    const query = operation?.query ?? {};
    properties.page = { type: 'integer', minimum: 1, description: 'Page number, starting at 1 (default 1).' };
    properties.pageSize = {
      type: 'integer',
      minimum: 1,
      ...(query.maxPageSize ? { maximum: query.maxPageSize } : {}),
      description: 'Records per page.',
    };
    if (query.allowFilter !== false) {
      properties.search = { type: 'string', description: `Text to search for in the ${label} records.` };
    }
    if (query.allowSort !== false) {
      properties.sort = { type: 'string', description: 'Comma-separated field names to sort by; put - before a name for descending order.' };
    }
    if (query.countMode !== 'none' && query.countMode !== 'exact') {
      properties.includeCount = { type: 'boolean', description: 'Whether to return the total record count (default true).' };
    }
  }

  const readFields = method === 'GET'
    ? (operation?.fields?.read?.length ? operation.fields.read : (metadata.derived?.docHints?.outputFields ?? []))
    : [];
  const skeleton: OperationDefinition = {
    ...baseOperation(id),
    routes: [{ method, path: row.path }],
    summary: '',
    purpose: '',
    input: {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
    },
    ...(readFields.length > 0
      ? { output: { fields: unique(readFields).map((name) => ({ name, description: fieldText(name) })) } }
      : {}),
    ...riskOf(method, 'write'),
    ...(searchTerms.length > 0 ? { searchTerms } : {}),
  };
  return { skeleton, chatDescription: parseChatDescription(operation?.chatDescription) };
};

const serverFunctionOperation = (row: RuntimeFunctionRow, metadata: ServerFunctionMetadataJson | null): RuntimeOperationParts | null => {
  const method = toMethod(row.method);
  if (!method || !row.path) return null;
  const id = runtimeOperationId('fn', row.folder, row.name);
  const hints = metadata?.derived?.docHints;
  const properties: Record<string, OperationJsonSchemaProperty> = {};
  const required: string[] = [];
  for (const name of routeParamNames(row.path)) {
    properties[name] = { type: 'string', description: `The ${name} path parameter.` };
    required.push(name);
  }
  const argumentNames = method === 'GET' || method === 'DELETE'
    ? [...(hints?.queryFields ?? [])]
    : [...(hints?.validationFields ?? []), ...(hints?.queryFields ?? [])];
  for (const name of unique(argumentNames)) {
    if (!ARGUMENT_NAME_PATTERN.test(name) || Object.hasOwn(properties, name)) continue;
    properties[name] = { type: 'string', description: `The ${name} field.` };
  }
  const input: OperationInputSchema = {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
  const outputFields = method === 'GET' ? unique(hints?.outputFields ?? []) : [];
  const skeleton: OperationDefinition = {
    ...baseOperation(id),
    routes: [{ method, path: row.path }],
    summary: '',
    purpose: '',
    input,
    ...(outputFields.length > 0
      ? { output: { fields: outputFields.map((name) => ({ name, description: `The ${name} field.` })) } }
      : {}),
    // A Server Function runs arbitrary code: anything but a read is sensitive.
    ...riskOf(method, 'sensitive'),
  };
  return { skeleton, chatDescription: parseChatDescription(metadata?.chatDescription) };
};

/** The operation one managed function would be, with its stored chat description; null when it is none. */
export const deriveRuntimeOperationParts = (
  row: RuntimeFunctionRow,
  lookups: RuntimeOperationLookups,
): RuntimeOperationParts | null => {
  const metadata = parseMetadata(row.metadata_json);
  if (metadata?.origin === 'data-api') return dataApiOperation(row, metadata as DataApiFunctionMetadata, lookups);
  if (row.engine_type === 'DATA_API') return null;
  return serverFunctionOperation(row, metadata as ServerFunctionMetadataJson | null);
};

const trimmedLines = (lines: readonly string[]): string => lines.map((line) => line.trim()).filter(Boolean).join('\n');

/**
 * The skeleton with the builder's chat description: summary, purpose, title and examples per
 * culture, and the field texts it gives (generated descriptions stay for fields it leaves out).
 * Input fields are only the derived ones (what the route accepts); output fields may be added.
 */
export const describeRuntimeOperation = (skeleton: OperationDefinition, description: ChatDescription): OperationDefinition => {
  const properties: Record<string, OperationJsonSchemaProperty> = {};
  for (const [name, property] of Object.entries(skeleton.input.properties)) {
    properties[name] = { ...property, description: description.fields?.[name]?.trim() || property.description };
  }
  // Output fields: the derived ones, plus any the builder names that the code scan did not find.
  const outputFields = (skeleton.output?.fields ?? []).map((field) => ({
    name: field.name,
    description: description.outputFields?.[field.name]?.trim() || field.description,
  }));
  for (const [name, text] of Object.entries(description.outputFields ?? {})) {
    if (ARGUMENT_NAME_PATTERN.test(name) && text.trim() && !outputFields.some((field) => field.name === name)) {
      outputFields.push({ name, description: text.trim() });
    }
  }
  return {
    ...skeleton,
    summary: description.summary.trim(),
    purpose: description.purpose.trim(),
    input: { ...skeleton.input, properties },
    ...(outputFields.length > 0 ? { output: { fields: outputFields } } : {}),
    texts: {
      us: { title: description.title.en.trim(), examples: trimmedLines(description.examples.en) },
      ir: { title: description.title.fa.trim(), examples: trimmedLines(description.examples.fa) },
      iq: { title: description.title.ar.trim(), examples: trimmedLines(description.examples.ar) },
    },
  };
};

/** What a draft or a check is about: the operation id, route and field names. */
export const chatDescriptionTarget = (skeleton: OperationDefinition): ChatDescriptionTarget => ({
  operationId: skeleton.id,
  method: skeleton.routes[0]!.method,
  path: skeleton.routes[0]!.path,
  inputFields: Object.keys(skeleton.input.properties),
  outputFields: (skeleton.output?.fields ?? []).map((field) => field.name),
});

/** How the operation with this description (none: an empty one) falls short of the bar. */
export const chatDescriptionProblems = (skeleton: OperationDefinition, description: ChatDescription | null): DescriptionProblem[] => {
  const described = describeRuntimeOperation(skeleton, description ?? emptyChatDescription());
  return checkDescriptionBar(described, described.texts!).map(({ point, problem }) => ({ point, problem }));
};

/** Operations for every published Data API endpoint and Server Function that has a chat description. */
export const deriveRuntimeOperations = (
  rows: readonly RuntimeFunctionRow[],
  lookups: RuntimeOperationLookups,
): OperationDefinition[] => {
  const operations: OperationDefinition[] = [];
  for (const row of rows) {
    const parts = deriveRuntimeOperationParts(row, lookups);
    if (parts?.chatDescription) operations.push(describeRuntimeOperation(parts.skeleton, parts.chatDescription));
  }
  return operations.sort((left, right) => left.id.localeCompare(right.id));
};

export type RuntimeOperationsDeps = {
  registry: OperationRegistry;
  /** Changes on every managed-function write, in any process. */
  readStamp: () => string;
  listRows: () => Promise<readonly RuntimeFunctionRow[]>;
  lookups: RuntimeOperationLookups;
};

const defaultDeps = (): RuntimeOperationsDeps => ({
  registry: operationRegistry,
  readStamp: getManagedFunctionIndexUpdatedAt,
  listRows: listManagedFunctionRouteRows,
  lookups: { definitionById: getEdgeApiDefinitionById, modelById: getEdgeModelById },
});

/** Rebuilds the runtime bucket when asked (dirty) or when the managed-function index changed. */
export const createRuntimeOperationsRefresher = (deps: RuntimeOperationsDeps) => {
  let builtStamp: string | null = null;
  let building: Promise<void> | null = null;
  return async (): Promise<void> => {
    if (building) return building;
    const stamp = deps.readStamp();
    const dirty = takeRuntimeOperationsDirty();
    if (!dirty && stamp === builtStamp) return;
    building = (async () => {
      try {
        const operations = deriveRuntimeOperations(await deps.listRows(), deps.lookups);
        const rejected = deps.registry.replaceRuntimeOperations(operations);
        if (rejected.length > 0) {
          console.warn(`[api-catalog] ${rejected.length} runtime operation(s) left out:`, rejected.map((item) => `${item.id} (${item.reason})`).join(', '));
        }
        builtStamp = stamp;
      } catch (error) {
        builtStamp = null;
        console.warn('[api-catalog] runtime operations rebuild failed:', error instanceof Error ? error.message : error);
      }
    })().finally(() => {
      building = null;
    });
    return building;
  };
};

let defaultRefresher: (() => Promise<void>) | null = null;

/** Call before find_operations, run_operation and catalog listings. Cheap when nothing changed. */
export const ensureRuntimeOperationsFresh = (): Promise<void> => {
  defaultRefresher ??= createRuntimeOperationsRefresher(defaultDeps());
  return defaultRefresher();
};
