import {
  OPERATION_HTTP_METHODS,
  RUNTIME_CATALOG_ID,
  type OperationHttpMethod,
  type OperationInputSchema,
  type OperationJsonSchemaProperty,
  type OperationRisk,
  type OperationTag,
} from '../../../shared/api/contracts/api-catalog/types';
import type { EdgeApiDefinition, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import type { ServerFunctionMetadataJson } from '../../../shared/api/contracts/server-functions/types';
import { resolveDefaultDataApiRequiredFields } from '../../../shared/lib/edgeApiOperations';
import { getManagedFunctionIndexUpdatedAt } from '../../../core/functions/FunctionFileStore';
import { listManagedFunctionRouteRows } from '../../domain/functions/functionRepository';
import { getEdgeApiDefinitionById } from '../data-api/edgeApiStore';
import { getEdgeModelById } from '../data-api/edgeModelStore';
import { operationRegistry, routeParamNames, type OperationDefinition, type OperationRegistry } from './operationRegistry';
import { takeRuntimeOperationsDirty } from './runtimeOperationsFreshness';

/**
 * #31 Phase 2 — APIs made at runtime become API catalog operations, so EndO finds them with
 * find_operations and runs them with run_operation as the user. One source covers both kinds: the
 * managed-function store (published Data API endpoints and Server Functions). Per-user access is the
 * functions' own access control, already applied by route access (`routeAccess.ts`).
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
  definitionById: (id: string) => Pick<EdgeApiDefinition, 'key' | 'label' | 'openapi'> | null;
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
  };
  model?: { objectName?: string; columns?: Array<{ field: string; name: string }> };
  derived?: { docHints?: { validationFields?: string[]; outputFields?: string[] } };
};

const DATA_API_SUMMARY: Record<DataApiKind, (label: string) => string> = {
  list: (label) => `Lists ${label} records.`,
  getOne: (label) => `Reads one ${label} record.`,
  create: (label) => `Creates a ${label} record.`,
  update: (label) => `Updates a ${label} record.`,
  patch: (label) => `Changes some fields of a ${label} record.`,
  delete: (label) => `Deletes a ${label} record.`,
  lookup: (label) => `Looks up ${label} records.`,
};

const DATA_API_PURPOSE: Record<DataApiKind, (label: string) => string> = {
  list: (label) => `Use it to list, search or page through ${label} records.`,
  getOne: (label) => `Use it to read one ${label} record by its key.`,
  create: (label) => `Use it to add a new ${label} record.`,
  update: (label) => `Use it to change the fields of one ${label} record.`,
  patch: (label) => `Use it to change only some fields of one ${label} record.`,
  delete: (label) => `Use it to delete one ${label} record.`,
  lookup: (label) => `Use it to find ${label} records by name or title and get their key.`,
};

/** Routines and pivots take inputs a flat schema cannot describe; they stay out of the catalog. */
const isDataApiKind = (value: unknown): value is DataApiKind => (
  typeof value === 'string' && value in DATA_API_SUMMARY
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

const firstSentence = (text: string): string => {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  const match = /^(.+?[.!?])(\s|$)/.exec(trimmed);
  const sentence = match ? match[1]! : trimmed;
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
};

const unique = (values: readonly string[]): string[] => [...new Set(values)];

const baseOperation = (id: string) => ({
  id,
  catalogId: RUNTIME_CATALOG_ID,
  titleKey: `apiCatalog.ops.${id}.title`,
  examplesKey: `apiCatalog.ops.${id}.examples`,
});

const dataApiOperation = (
  row: RuntimeFunctionRow,
  metadata: DataApiFunctionMetadata,
  lookups: RuntimeOperationLookups,
): OperationDefinition | null => {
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
      properties[field] = { type: jsonTypeOfColumn(columnOf(field)), description: `Value of the ${field} column.` };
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
  const operatorSummary = definition.openapi.summary?.trim();
  return {
    ...baseOperation(id),
    routes: [{ method, path: row.path }],
    summary: DATA_API_SUMMARY[kind](label),
    purpose: operatorSummary ? firstSentence(operatorSummary) : DATA_API_PURPOSE[kind](label),
    input: {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
    },
    ...(readFields.length > 0
      ? { output: { fields: unique(readFields).map((name) => ({ name, description: `Value of the ${name} column.` })) } }
      : {}),
    ...riskOf(method, 'write'),
  };
};

const serverFunctionOperation = (row: RuntimeFunctionRow, metadata: ServerFunctionMetadataJson | null): OperationDefinition | null => {
  const summaryText = metadata?.apiDoc?.summary?.trim();
  // An undescribed function stays invisible: EndO cannot match it to what the user asks.
  if (!summaryText) return null;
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
  const description = metadata?.apiDoc?.description?.trim();
  const input: OperationInputSchema = {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
  const outputFields = method === 'GET' ? unique(hints?.outputFields ?? []) : [];
  return {
    ...baseOperation(id),
    routes: [{ method, path: row.path }],
    summary: firstSentence(summaryText),
    purpose: description || summaryText,
    input,
    ...(outputFields.length > 0
      ? { output: { fields: outputFields.map((name) => ({ name, description: `The ${name} field.` })) } }
      : {}),
    // A Server Function runs arbitrary code: anything but a read is sensitive.
    ...riskOf(method, 'sensitive'),
  };
};

/** Operations for every published Data API endpoint and every described Server Function. */
export const deriveRuntimeOperations = (
  rows: readonly RuntimeFunctionRow[],
  lookups: RuntimeOperationLookups,
): OperationDefinition[] => {
  const operations: OperationDefinition[] = [];
  for (const row of rows) {
    const metadata = parseMetadata(row.metadata_json);
    const operation = metadata?.origin === 'data-api'
      ? dataApiOperation(row, metadata as DataApiFunctionMetadata, lookups)
      : row.engine_type === 'DATA_API'
        ? null
        : serverFunctionOperation(row, metadata as ServerFunctionMetadataJson | null);
    if (operation) operations.push(operation);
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
