import path from 'node:path';
import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import { createEdgeDbQueryExecutor } from '../../../../../core/database/EdgeDbRouter';
import type { EdgeDbQueryFn } from '../../../server-function.service';
import {
  getDataSourcesFromSettings,
  toApiDataSource,
} from '../../../../db/dataSourcesStore';
import {
  buildReadOnlyConnectionSource,
  readQueryReadonlyLimits,
  runOnReadOnlyConnection,
  type QueryReadonlyLimits,
  type ReadOnlyQueryRunner,
} from '../../../data-sources/readOnlyConnection';
import {
  applyRowLimit,
  checkReferencedSchemas,
  isReadOnlySqlDialect,
  parseReadOnlySql,
} from './readOnlySql';
import {
  edgeModelSemanticDigest,
  type EdgeModelDefinition,
} from '../../../../../shared/api/contracts/data-api';
import { listEdgeModels } from '../../../data-api/edgeModelStore';
import {
  INCLUDE_ROWS_FOR_MODEL_ARG,
  INCLUDE_ROWS_FOR_MODEL_PARAMETER,
  parseIncludeRowsForModel,
  splitRowsForChat,
} from '../../privacy/dataResultForChat';
import {
  listDataSourceObjectFields,
  listDataSourceSchemaObjects,
  type SchemaObjectType,
} from '../../../../utils/dataSourceSchemaIntrospection';

export const LIST_DATA_SOURCES_TOOL_NAME = 'list_data_sources';
export const DESCRIBE_SCHEMA_TOOL_NAME = 'describe_schema';
export const QUERY_READONLY_TOOL_NAME = 'query_readonly';

const QUERY_READONLY_MAX_BYTES = 256_000;

const SCHEMA_OBJECT_TYPES = new Set<SchemaObjectType>(['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION']);

export { validateReadOnlySql } from './readOnlySql';
export type { QueryReadonlyLimits } from '../../../data-sources/readOnlyConnection';

export type DataToolsDeps = {
  getSettingsPath: () => string;
  /** Edge models, for the semantic layer `describe_schema` adds (decision 16). */
  listModels: () => readonly EdgeModelDefinition[];
  /** Main connection: schema browsing only. `query_readonly` never uses it. */
  edgeDbQuery: EdgeDbQueryFn;
  /** Runs `query_readonly` on the data source's read-only login. */
  readOnlyQuery: ReadOnlyQueryRunner;
  getQueryReadonlyLimits: () => QueryReadonlyLimits;
};

export const sanitizeDataSourceForAgent = (
  source: ReturnType<typeof toApiDataSource>,
) => ({
  id: source.id,
  name: source.name,
  type: source.type,
  host: source.host,
  port: source.port,
  database: source.database,
  username: source.username,
  status: source.status,
  isDefault: source.isDefault,
  created_at: source.created_at,
  updated_at: source.updated_at,
  hasPassword: source.hasPassword,
  /** Whether `query_readonly` can run here: an admin set a read-only login. */
  readOnlyAccessConfigured: source.readOnlyAccess.configured,
  allowedSchemas: source.readOnlyAccess.allowedSchemas,
});

const parseSchemaObjectType = (value: unknown): SchemaObjectType | null => {
  const normalized = String(value || '').trim().toUpperCase();
  return SCHEMA_OBJECT_TYPES.has(normalized as SchemaObjectType)
    ? normalized as SchemaObjectType
    : null;
};

const resolveDataSource = (settingsPath: string, dataSourceId: string) => {
  const normalizedId = dataSourceId.trim();
  if (!normalizedId) {
    return { ok: false as const, summary: 'dataSourceId is required.', error: 'missing_data_source_id' };
  }

  const source = getDataSourcesFromSettings(settingsPath).find((item) => item.id === normalizedId);
  if (!source) {
    return {
      ok: false as const,
      summary: `Data source "${normalizedId}" was not found.`,
      error: 'data_source_not_found',
    };
  }

  return { ok: true as const, source };
};

const modelNameLookup = (models: readonly EdgeModelDefinition[]) => {
  const byId = new Map(models.map((model) => [model.id, model.objectName]));
  return (modelId: string): string | null => byId.get(modelId) ?? null;
};

/** The data source's Edge models that have a semantic layer. */
const semanticModelsOf = (deps: DataToolsDeps, dataSourceId: string) => {
  const models = deps.listModels();
  return {
    modelName: modelNameLookup(models),
    models: models.filter((model) => model.dataSourceId === dataSourceId && model.semantic),
  };
};

const truncateQueryResult = (rows: unknown[], maxRows: number): { rows: unknown[]; truncated: boolean } => {
  const limited = rows.slice(0, maxRows);
  let serialized = JSON.stringify(limited);
  let truncated = limited.length < rows.length;

  while (serialized.length > QUERY_READONLY_MAX_BYTES && limited.length > 1) {
    limited.pop();
    serialized = JSON.stringify(limited);
    truncated = true;
  }

  if (Buffer.byteLength(serialized, 'utf8') > QUERY_READONLY_MAX_BYTES) {
    return { rows: [], truncated: true };
  }

  return { rows: limited, truncated };
};

export const executeListDataSources = (deps: DataToolsDeps) => {
  const items = getDataSourcesFromSettings(deps.getSettingsPath()).map((source) => (
    sanitizeDataSourceForAgent(toApiDataSource(source))
  ));

  return {
    ok: true as const,
    summary: `Listed ${items.length} configured data source(s).`,
    data: { items, totalCount: items.length },
  };
};

export const executeDescribeSchema = async (
  args: Record<string, unknown>,
  deps: DataToolsDeps,
) => {
  const dataSourceId = typeof args.dataSourceId === 'string' ? args.dataSourceId : '';
  const resolved = resolveDataSource(deps.getSettingsPath(), dataSourceId);
  if (!resolved.ok) {
    return resolved;
  }

  const objectType = parseSchemaObjectType(args.objectType);
  const objectName = typeof args.objectName === 'string' ? args.objectName.trim() : '';

  if (objectName) {
    if (!objectType) {
      return {
        ok: false as const,
        summary: 'objectType is required when objectName is provided (TABLE, VIEW, PROCEDURE, or FUNCTION).',
        error: 'missing_object_type',
      };
    }

    const fields = await listDataSourceObjectFields(
      deps.edgeDbQuery,
      resolved.source.type,
      objectType,
      objectName,
      {
        dataSourceId: resolved.source.id,
        database: resolved.source.database,
      },
    );

    const { models, modelName } = semanticModelsOf(deps, resolved.source.id);
    const model = models.find((item) => item.objectType === objectType && item.objectName.toLowerCase() === objectName.toLowerCase());
    const semantic = model ? edgeModelSemanticDigest(model.semantic, modelName) : undefined;

    return {
      ok: true as const,
      summary: `Described ${objectType} "${objectName}" on ${resolved.source.name} (${fields.length} field(s)).`,
      data: {
        dataSourceId: resolved.source.id,
        dataSourceName: resolved.source.name,
        objectType,
        objectName,
        fields,
        ...(model && semantic ? { edgeModelId: model.id, semantic } : {}),
      },
    };
  }

  const catalog: Record<SchemaObjectType, string[]> = {
    TABLE: [],
    VIEW: [],
    PROCEDURE: [],
    FUNCTION: [],
  };

  if (objectType) {
    catalog[objectType] = await listDataSourceSchemaObjects(
      deps.edgeDbQuery,
      resolved.source.type,
      objectType,
      {
        dataSourceId: resolved.source.id,
        database: resolved.source.database,
      },
    );
  } else {
    await Promise.all((['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION'] as SchemaObjectType[]).map(async (type) => {
      catalog[type] = await listDataSourceSchemaObjects(
        deps.edgeDbQuery,
        resolved.source.type,
        type,
        {
          dataSourceId: resolved.source.id,
          database: resolved.source.database,
        },
      );
    }));
  }

  const totalObjects = Object.values(catalog).reduce((count, names) => count + names.length, 0);

  // What the listed tables mean and what people call them, so a Persian word finds its table.
  const { models: semanticModels } = semanticModelsOf(deps, resolved.source.id);
  const meanings: Record<string, { description?: string; synonyms?: NonNullable<EdgeModelDefinition['semantic']>['synonyms'] }> = {};
  for (const model of semanticModels) {
    if (!catalog[model.objectType].includes(model.objectName)) continue;
    const digest = edgeModelSemanticDigest(model.semantic);
    if (!digest?.description && !digest?.synonyms) continue;
    meanings[model.objectName] = {
      ...(digest.description ? { description: digest.description } : {}),
      ...(digest.synonyms ? { synonyms: digest.synonyms } : {}),
    };
  }

  return {
    ok: true as const,
    summary: objectType
      ? `Listed ${catalog[objectType].length} ${objectType} object(s) on ${resolved.source.name}.`
      : `Listed ${totalObjects} schema object(s) on ${resolved.source.name}.`,
    data: {
      dataSourceId: resolved.source.id,
      dataSourceName: resolved.source.name,
      catalog,
      ...(Object.keys(meanings).length > 0 ? { meanings } : {}),
    },
  };
};

const parseQueryParams = (raw: unknown): unknown[] => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export const executeQueryReadonly = async (
  args: Record<string, unknown>,
  deps: DataToolsDeps,
) => {
  const dataSourceId = typeof args.dataSourceId === 'string' ? args.dataSourceId : '';
  const sql = typeof args.sql === 'string' ? args.sql : '';
  const params = parseQueryParams(args.params);

  const resolved = resolveDataSource(deps.getSettingsPath(), dataSourceId);
  if (!resolved.ok) {
    return resolved;
  }
  const { source } = resolved;

  if (!isReadOnlySqlDialect(source.type)) {
    return {
      ok: false as const,
      summary: `query_readonly supports SQL Server, PostgreSQL, MySQL and Oracle data sources only (not ${source.type}).`,
      error: 'unsupported_data_source_type',
    };
  }

  const access = source.readOnlyAccess;
  if (!access || !access.password) {
    return {
      ok: false as const,
      summary: `Data source "${source.name}" has no read-only login for the assistant. An admin must set one in Data Sources → edit "${source.name}" → Read-only access for the assistant (setup scripts: docs/how-to/query-readonly-login/).`,
      error: 'read_only_login_missing',
    };
  }

  const parsed = parseReadOnlySql(sql, source.type);
  if (!parsed.ok) {
    return { ok: false as const, summary: parsed.reason, error: 'invalid_sql' };
  }

  const schemaCheck = checkReferencedSchemas(parsed.tokens, source.type, access.allowedSchemas, source.database ?? '');
  if (!schemaCheck.ok) {
    return { ok: false as const, summary: schemaCheck.reason, error: schemaCheck.error };
  }

  const limits = deps.getQueryReadonlyLimits();
  const limited = applyRowLimit(parsed, source.type, limits.maxRows + 1);
  if (!limited.ok) {
    return { ok: false as const, summary: limited.reason, error: 'invalid_sql' };
  }

  try {
    const connection = buildReadOnlyConnectionSource(source, access, limits.timeoutMs);
    const fetched = await deps.readOnlyQuery(connection, limited.sql, params);
    const hitRowLimit = fetched.length > limits.maxRows;
    const { rows, truncated: truncatedBySize } = truncateQueryResult(fetched, limits.maxRows);
    const truncated = hitRowLimit || truncatedBySize;
    // #31 decision 17 — the rows go to the chat as a table; the model gets a summary unless it asked.
    const { forModel, uiAttachment } = splitRowsForChat(rows as Array<Record<string, unknown>>, {
      truncated,
      includeRowsForModel: parseIncludeRowsForModel(args[INCLUDE_ROWS_FOR_MODEL_ARG]),
    });

    return {
      ok: true as const,
      summary: truncated
        ? `Query returned ${rows.length} row(s) (truncated: more rows exist than the read-only limit of ${limits.maxRows}).`
        : `Query returned ${rows.length} row(s).`,
      data: {
        dataSourceId: source.id,
        dataSourceName: source.name,
        count: rows.length,
        truncated,
        maxRows: limits.maxRows,
        ...forModel,
        source: { id: source.id, name: source.name, type: source.type },
      },
      uiAttachment,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false as const,
      summary: `Read-only query failed: ${message}`,
      error: 'query_failed',
    };
  }
};

export const createDefaultDataToolsDeps = (): DataToolsDeps => {
  const settingsPath = path.join(process.cwd(), 'settings.json');
  return {
    getSettingsPath: () => settingsPath,
    listModels: listEdgeModels,
    edgeDbQuery: createEdgeDbQueryExecutor({
      getDataSources: () => getDataSourcesFromSettings(settingsPath),
    }),
    readOnlyQuery: runOnReadOnlyConnection,
    getQueryReadonlyLimits: () => readQueryReadonlyLimits(settingsPath),
  };
};

export const createDataTools = (deps: DataToolsDeps): NativeToolDefinition[] => [
  {
    name: LIST_DATA_SOURCES_TOOL_NAME,
    description: 'List configured AppEndO data sources (passwords redacted).',
    group: 'data',
    parameters: {
      type: 'object',
      properties: {},
    },
    execute: async () => executeListDataSources(deps),
  },
  {
    name: DESCRIBE_SCHEMA_TOOL_NAME,
    description: 'Describe schema objects on a data source. Omit objectName for full catalog (plus meanings: what modeled tables are and their Persian/English/Arabic synonyms); provide objectType + objectName for field details and, when modeled, its semantic layer (column meanings, synonyms, enum values, relationships).',
    group: 'data',
    parameters: {
      type: 'object',
      properties: {
        dataSourceId: {
          type: 'string',
          description: 'Target data source id from list_data_sources.',
        },
        objectType: {
          type: 'string',
          description: 'Optional object type: TABLE, VIEW, PROCEDURE, or FUNCTION.',
        },
        objectName: {
          type: 'string',
          description: 'Optional object name — when set, returns field metadata for that object.',
        },
      },
      required: ['dataSourceId'],
    },
    execute: async (args) => executeDescribeSchema(args, deps),
  },
  {
    name: QUERY_READONLY_TOOL_NAME,
    description: 'Run one read-only SQL query (SELECT or WITH) on a SQL data source, as its read-only login, limited to its allowed schemas, a timeout and a row limit (truncated=true when more rows exist). Uses ? bind parameters. The user sees the returned rows as a table; you get a summary unless includeRowsForModel is true. Prefer SQL that computes the answer (COUNT, SUM, GROUP BY) over reading rows. For a data question, call find_verified_queries first: a verified answer of kind sql runs here with its SQL, adapted only in its values.',
    group: 'data',
    parameters: {
      type: 'object',
      properties: {
        dataSourceId: {
          type: 'string',
          description: 'Target data source id from list_data_sources.',
        },
        sql: {
          type: 'string',
          description: 'Read-only SQL statement.',
        },
        params: {
          type: 'string',
          description: 'Optional bind parameters array (JSON array).',
        },
        [INCLUDE_ROWS_FOR_MODEL_ARG]: INCLUDE_ROWS_FOR_MODEL_PARAMETER,
      },
      required: ['dataSourceId', 'sql'],
    },
    execute: async (args) => executeQueryReadonly(args, deps),
  },
];
