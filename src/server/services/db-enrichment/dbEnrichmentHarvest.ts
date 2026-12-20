import { createHash } from 'node:crypto';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import type {
  DbEnrichmentObjectRef,
  DbEnrichmentObjectType,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import type { SchemaFieldInfo } from '../../utils/dataSourceSchemaIntrospection';
import { mapWithConcurrency, tokenizeIdentifier } from '../../utils/sqlSchemaSemantics';
import type { DataSourcesService } from '../data-sources.service';
import type { EdgeDbQueryFn } from '../server-function.service';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItemInput } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import {
  buildCommentsSql,
  buildDefinitionsSql,
  buildRowCountsSql,
  buildTriggersSql,
  toHarvestDialect,
} from './dbEnrichmentHarvestSql';
import type { DbEnrichmentResourceTracker } from './dbEnrichmentResources';
import { executionsByObject, readQueryLog } from './dbEnrichmentQueryLog';
import * as queryPatternRepository from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';

/**
 * #112 Phase 1 — Harvest: reads every object of a data source (tables, views, procedures,
 * functions, triggers), their columns or parameters, declared foreign keys, definitions, comments
 * already in the database, approximate row counts and the dependencies between objects. No model
 * is called. Only catalog reads; nothing is written to the customer database.
 */

export type HarvestedObject = {
  objectType: DbEnrichmentObjectType;
  objectName: string;
  columns: SchemaFieldInfo[];
  parameters: SchemaFieldInfo[];
  relations: SchemaRelationEdge[];
  definition: string | null;
  parentObject: string | null;
  rowCount: number | null;
  comment: string | null;
  columnComments: Map<string, string>;
  dependsOn: DbEnrichmentObjectRef[];
  usedBy: DbEnrichmentObjectRef[];
  incomingReferences: number;
  /** How many times the query log saw the object used (0 when the log was not read). */
  queryExecutions: number;
  importance: number;
  outOfScope: boolean;
  definitionHash: string;
  /** True when the definition hash differs from the stored one (or the object is new). */
  changed: boolean;
  /** True when a column of the object has never been profiled. */
  missingProfile: boolean;
};

type Row = Record<string, unknown>;

const readString = (row: Row, ...keys: string[]): string | null => {
  for (const key of keys) {
    for (const candidate of [key, key.toUpperCase(), key.toLowerCase()]) {
      const value = row[candidate];
      if (typeof value === 'string' && value.trim()) return value;
    }
  }
  return null;
};

const readNumber = (row: Row, ...keys: string[]): number | null => {
  for (const key of keys) {
    for (const candidate of [key, key.toUpperCase(), key.toLowerCase()]) {
      const value = row[candidate];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'bigint') return Number(value);
      if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
    }
  }
  return null;
};

const runCatalogQuery = async (
  edgeDbQuery: EdgeDbQueryFn,
  sql: string,
  context: { dataSourceId: string; database?: string },
): Promise<Row[]> => {
  const result = await edgeDbQuery(sql, [], context);
  return (Array.isArray(result.data) ? result.data : []).filter((row): row is Row => Boolean(row) && typeof row === 'object');
};

const objectKey = (objectType: string, objectName: string): string => `${objectType}:${objectName.toLowerCase()}`;

const humanize = (name: string): string => {
  const words = tokenizeIdentifier(name.replace(/^@/, ''));
  if (words.length === 0) return name;
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Compiles the out-of-scope patterns once; an invalid pattern is ignored rather than failing the run. */
const compilePatterns = (patterns: string[]): RegExp[] => patterns.flatMap((pattern) => {
  try {
    return [new RegExp(pattern, 'i')];
  } catch {
    return [];
  }
});

const hashObject = (object: Pick<HarvestedObject, 'columns' | 'parameters' | 'relations' | 'definition' | 'parentObject'>): string => (
  createHash('sha256').update(JSON.stringify({
    columns: object.columns.map((column) => [column.name, column.dataType, column.nullable, column.isPrimaryKey]),
    parameters: object.parameters.map((parameter) => [parameter.name, parameter.dataType]),
    relations: object.relations.map((edge) => [edge.fromColumn, edge.toTable, edge.toColumn]),
    definition: object.definition ?? null,
    parentObject: object.parentObject ?? null,
  })).digest('hex')
);

const IDENTIFIER_TOKEN = /[A-Za-z_][A-Za-z0-9_$#]*/g;

/** Objects whose name appears as an identifier in a definition (comments and strings included: a cheap, recall-first scan). */
const findReferencedObjects = (
  definition: string,
  selfKey: string,
  byLowerName: Map<string, DbEnrichmentObjectRef[]>,
): DbEnrichmentObjectRef[] => {
  const found = new Map<string, DbEnrichmentObjectRef>();
  for (const token of definition.match(IDENTIFIER_TOKEN) ?? []) {
    const refs = byLowerName.get(token.toLowerCase());
    if (!refs) continue;
    for (const ref of refs) {
      const key = objectKey(ref.objectType, ref.objectName);
      if (key !== selfKey) found.set(key, ref);
    }
  }
  return [...found.values()];
};

export const harvestDataSource = async (input: {
  dataSourcesService: DataSourcesService;
  edgeDbQuery: EdgeDbQueryFn;
  dataSourceId: string;
  sourceType: string;
  database?: string;
  settings: DbEnrichmentSettings;
  runId: number;
  resources: DbEnrichmentResourceTracker;
  emit: (message: string) => Promise<void>;
}): Promise<HarvestedObject[]> => {
  const { dataSourcesService, edgeDbQuery, dataSourceId, settings, resources, emit } = input;
  const context = { dataSourceId, database: input.database };
  const dialect = toHarvestDialect(input.sourceType);

  const catalog = (await dataSourcesService.listSchemaCatalog(dataSourceId)).body.catalog;
  const catalogCount = catalog.TABLE.length + catalog.VIEW.length + catalog.PROCEDURE.length + catalog.FUNCTION.length;
  resources.used('catalog', catalogCount);

  // Module definitions, in one query.
  const definitions = new Map<string, string>();
  const definitionsSql = dialect ? buildDefinitionsSql(dialect) : null;
  const modulesTotal = catalog.VIEW.length + catalog.PROCEDURE.length + catalog.FUNCTION.length;
  if (!definitionsSql) {
    resources.skipped('definitions', 'not_supported_for_dialect');
  } else {
    try {
      for (const row of await runCatalogQuery(edgeDbQuery, definitionsSql, context)) {
        const name = readString(row, 'object_name');
        const kind = readString(row, 'object_kind');
        const definition = readString(row, 'definition');
        if (name && kind && definition) definitions.set(objectKey(kind.toUpperCase(), name), definition);
      }
      const readable = [...definitions.keys()].filter((key) => !key.startsWith('TRIGGER:')).length;
      if (modulesTotal === 0) resources.skipped('definitions', 'none_found');
      else if (readable === 0) resources.skipped('definitions', 'no_permission');
      else if (readable < modulesTotal) resources.set('definitions', 'partial', { reason: 'no_permission', count: readable });
      else resources.used('definitions', readable);
    } catch (error) {
      resources.failed('definitions', error);
    }
  }

  // Triggers.
  const triggers: Array<{ name: string; table: string; definition: string | null }> = [];
  const triggersSql = dialect ? buildTriggersSql(dialect) : null;
  if (!triggersSql) {
    resources.skipped('triggers', 'not_supported_for_dialect');
  } else {
    try {
      for (const row of await runCatalogQuery(edgeDbQuery, triggersSql, context)) {
        const name = readString(row, 'trigger_name');
        const table = readString(row, 'table_name');
        if (name && table) triggers.push({ name, table, definition: readString(row, 'definition') });
      }
      if (triggers.length === 0) resources.skipped('triggers', 'none_found');
      else resources.used('triggers', triggers.length);
    } catch (error) {
      resources.failed('triggers', error);
    }
  }

  // Approximate row counts.
  const rowCounts = new Map<string, number>();
  const rowCountsSql = dialect ? buildRowCountsSql(dialect) : null;
  if (!rowCountsSql) {
    resources.skipped('rowCounts', 'not_supported_for_dialect');
  } else {
    try {
      for (const row of await runCatalogQuery(edgeDbQuery, rowCountsSql, context)) {
        const name = readString(row, 'object_name');
        const count = readNumber(row, 'row_count');
        if (name && count !== null) rowCounts.set(name.toLowerCase(), Math.max(0, count));
      }
      resources.used('rowCounts', rowCounts.size);
    } catch (error) {
      resources.failed('rowCounts', error);
    }
  }

  // Comments already in the database (MS_Description, COMMENT ON, MySQL comments).
  const objectComments = new Map<string, string>();
  const columnComments = new Map<string, Map<string, string>>();
  const commentsSql = dialect ? buildCommentsSql(dialect) : null;
  if (!commentsSql) {
    resources.skipped('existingComments', 'not_supported_for_dialect');
  } else {
    try {
      let count = 0;
      for (const row of await runCatalogQuery(edgeDbQuery, commentsSql, context)) {
        const objectName = readString(row, 'object_name');
        const columnName = readString(row, 'column_name');
        const comment = readString(row, 'comment')?.trim();
        if (!objectName || !comment) continue;
        count += 1;
        if (columnName) {
          const map = columnComments.get(objectName.toLowerCase()) ?? new Map<string, string>();
          map.set(columnName, comment);
          columnComments.set(objectName.toLowerCase(), map);
        } else {
          objectComments.set(objectName.toLowerCase(), comment);
        }
      }
      if (count === 0) resources.skipped('existingComments', 'none_found');
      else resources.used('existingComments', count);
    } catch (error) {
      resources.failed('existingComments', error);
    }
  }

  // Columns, parameters and foreign keys, per object (proven introspection, bounded concurrency).
  type Planned = { objectType: DbEnrichmentObjectType; objectName: string; parentObject?: string; triggerDefinition?: string | null };
  const planned: Planned[] = [
    ...catalog.TABLE.map((name) => ({ objectType: 'TABLE' as const, objectName: name })),
    ...catalog.VIEW.map((name) => ({ objectType: 'VIEW' as const, objectName: name })),
    ...catalog.PROCEDURE.map((name) => ({ objectType: 'PROCEDURE' as const, objectName: name })),
    ...catalog.FUNCTION.map((name) => ({ objectType: 'FUNCTION' as const, objectName: name })),
    ...triggers.map((trigger) => ({
      objectType: 'TRIGGER' as const,
      objectName: trigger.name,
      parentObject: trigger.table,
      triggerDefinition: trigger.definition,
    })),
  ];
  await emit(`Harvest: ${catalog.TABLE.length} table(s), ${catalog.VIEW.length} view(s), ${catalog.PROCEDURE.length} procedure(s), ${catalog.FUNCTION.length} function(s), ${triggers.length} trigger(s).`);

  let introspected = 0;
  const shapes = await mapWithConcurrency(planned, settings.harvest.concurrency, async (object) => {
    let fields: SchemaFieldInfo[] = [];
    let relations: SchemaRelationEdge[] = [];
    if (object.objectType !== 'TRIGGER') {
      try {
        fields = (await dataSourcesService.listObjectFields(dataSourceId, object.objectType, object.objectName)).body.items;
      } catch {
        fields = [];
      }
    }
    if (object.objectType === 'TABLE') {
      try {
        relations = (await dataSourcesService.listObjectRelations(dataSourceId, 'TABLE', object.objectName)).body.data.relations;
      } catch {
        relations = [];
      }
    }
    introspected += 1;
    if (introspected % 100 === 0) {
      await emit(`Harvest: introspected ${introspected}/${planned.length} object(s).`);
    }
    return { ...object, fields, relations };
  });

  // Dependencies between objects, from the definitions.
  const byLowerName = new Map<string, DbEnrichmentObjectRef[]>();
  for (const object of planned) {
    const refs = byLowerName.get(object.objectName.toLowerCase()) ?? [];
    refs.push({ objectType: object.objectType, objectName: object.objectName });
    byLowerName.set(object.objectName.toLowerCase(), refs);
  }
  const outOfScopePatterns = compilePatterns(settings.harvest.outOfScopePatterns);

  const harvested: HarvestedObject[] = shapes.map((shape) => {
    const key = objectKey(shape.objectType, shape.objectName);
    const definition = shape.objectType === 'TRIGGER'
      ? (shape.triggerDefinition ?? definitions.get(objectKey('TRIGGER', shape.objectName)) ?? null)
      : (shape.objectType === 'TABLE' ? null : definitions.get(key) ?? null);
    const dependsOn = definition ? findReferencedObjects(definition, key, byLowerName) : [];
    if (shape.parentObject && !dependsOn.some((ref) => ref.objectName.toLowerCase() === shape.parentObject!.toLowerCase())) {
      dependsOn.unshift({ objectType: 'TABLE', objectName: shape.parentObject });
    }
    const isRoutine = shape.objectType === 'PROCEDURE' || shape.objectType === 'FUNCTION';
    const outgoing = shape.relations.filter((edge) => edge.fromTable.toLowerCase() === shape.objectName.toLowerCase());
    return {
      objectType: shape.objectType,
      objectName: shape.objectName,
      columns: isRoutine ? [] : shape.fields,
      parameters: isRoutine ? shape.fields : [],
      relations: outgoing,
      definition,
      parentObject: shape.parentObject ?? null,
      rowCount: shape.objectType === 'TABLE' ? rowCounts.get(shape.objectName.toLowerCase()) ?? null : null,
      comment: objectComments.get(shape.objectName.toLowerCase()) ?? null,
      columnComments: columnComments.get(shape.objectName.toLowerCase()) ?? new Map(),
      dependsOn,
      usedBy: [],
      incomingReferences: 0,
      queryExecutions: 0,
      importance: 0,
      outOfScope: outOfScopePatterns.some((pattern) => pattern.test(shape.objectName)),
      definitionHash: '',
      changed: true,
      missingProfile: true,
    };
  });

  const byKey = new Map(harvested.map((object) => [objectKey(object.objectType, object.objectName), object]));
  for (const object of harvested) {
    for (const ref of object.dependsOn) {
      byKey.get(objectKey(ref.objectType, ref.objectName))?.usedBy.push({ objectType: object.objectType, objectName: object.objectName });
    }
    for (const edge of object.relations) {
      const target = byKey.get(objectKey('TABLE', edge.toTable));
      if (target) target.incomingReferences += 1;
    }
  }

  // #112 Phase 6 — the database's own query log: how often each table and view is really used.
  const objectNames = new Map<string, string>();
  for (const object of harvested) {
    if (object.objectType !== 'TABLE' && object.objectType !== 'VIEW') continue;
    const key = object.objectName.toLowerCase();
    if (!objectNames.has(key) || object.objectType === 'TABLE') objectNames.set(key, object.objectName);
  }
  const queryLog = await readQueryLog({ edgeDbQuery, context, dialect, settings, objectNames, resources });
  if (queryLog.read || !settings.queryLog.enabled) {
    await queryPatternRepository.replaceQueryPatterns(dataSourceId, input.runId, queryLog.patterns);
  }
  if (queryLog.patterns.length > 0) {
    const executions = executionsByObject(queryLog.patterns);
    for (const object of harvested) {
      if (object.objectType === 'TABLE' || object.objectType === 'VIEW') {
        object.queryExecutions = executions.get(object.objectName.toLowerCase()) ?? 0;
      }
    }
    await emit(`Harvest: query log read, ${queryLog.patterns.length} query shape(s).`);
  }

  // Importance: incoming foreign keys, size, use by other objects and (when the log was read) use
  // by real queries, each normalized to 0–1.
  const maxIncoming = Math.max(1, ...harvested.map((object) => object.incomingReferences));
  const maxRows = Math.max(1, ...harvested.map((object) => object.rowCount ?? 0));
  const maxUsedBy = Math.max(1, ...harvested.map((object) => object.usedBy.length));
  const maxExecutions = Math.max(1, ...harvested.map((object) => object.queryExecutions));
  const weights = settings.importanceWeights;
  const executionsWeight = queryLog.patterns.length > 0 ? weights.queryExecutions : 0;
  const weightSum = weights.incomingReferences + weights.rowCount + weights.usage + executionsWeight || 1;
  for (const object of harvested) {
    const references = object.incomingReferences / maxIncoming;
    const rows = Math.log10(1 + (object.rowCount ?? 0)) / Math.log10(1 + maxRows);
    const usage = object.usedBy.length / maxUsedBy;
    const executed = Math.log10(1 + object.queryExecutions) / Math.log10(1 + maxExecutions);
    object.importance = Number((((weights.incomingReferences * references) + (weights.rowCount * rows) + (weights.usage * usage) + (executionsWeight * executed)) / weightSum).toFixed(4));
    object.definitionHash = hashObject(object);
  }

  // Write each object's rows.
  const selfDescribingTokens = new Set(settings.describe.selfDescribingNameTokens.map((token) => token.toLowerCase()));
  let selfDescribingType: RegExp | null = null;
  try {
    selfDescribingType = settings.describe.selfDescribingTypePattern ? new RegExp(settings.describe.selfDescribingTypePattern, 'i') : null;
  } catch {
    selfDescribingType = null;
  }
  const confidence = settings.confidenceByBasis;
  let written = 0;
  await mapWithConcurrency(harvested, settings.harvest.concurrency, async (object) => {
    const items: DbEnrichmentItemInput[] = [];
    items.push(object.comment
      ? { itemKind: 'OBJECT', itemName: '', details: objectDetails(object), description: object.comment, confidence: confidence.existing_comment, confidenceBasis: 'existing_comment', status: 'inferred', evidence: [{ basis: 'existing_comment' }] }
      : { itemKind: 'OBJECT', itemName: '', details: objectDetails(object), description: null, confidence: null, confidenceBasis: null, status: 'pending', evidence: [] });

    const foreignKeyColumns = new Set(object.relations.map((edge) => edge.fromColumn));
    object.columns.forEach((column, ordinal) => {
      const details = {
        dataType: column.dataType,
        isPrimaryKey: column.isPrimaryKey,
        nullable: column.nullable,
        ordinal,
        existingComment: object.columnComments.get(column.name) ?? null,
      };
      const comment = object.columnComments.get(column.name);
      if (comment) {
        items.push({ itemKind: 'COLUMN', itemName: column.name, details, description: comment, confidence: confidence.existing_comment, confidenceBasis: 'existing_comment', status: 'inferred', evidence: [{ basis: 'existing_comment' }] });
        return;
      }
      // A foreign key always goes to the model: its lookup rows say far more than its name.
      const selfDescribing = column.isPrimaryKey || (!foreignKeyColumns.has(column.name) && (
        (selfDescribingType?.test(column.dataType) ?? false)
        || tokenizeIdentifier(column.name).some((token) => selfDescribingTokens.has(token))
      ));
      if (selfDescribing) {
        const text = column.isPrimaryKey
          ? `Primary key of ${object.objectName} (${column.dataType}).`
          : `${humanize(column.name)} (${column.dataType}).`;
        items.push({ itemKind: 'COLUMN', itemName: column.name, details, description: text, confidence: confidence.template, confidenceBasis: 'template', status: 'inferred', evidence: [{ basis: 'template', note: column.isPrimaryKey ? 'primary key' : 'self-describing name or type' }] });
        return;
      }
      items.push({ itemKind: 'COLUMN', itemName: column.name, details, description: null, confidence: null, confidenceBasis: null, status: 'pending', evidence: [] });
    });

    object.parameters.forEach((parameter, ordinal) => {
      items.push({
        itemKind: 'PARAMETER',
        itemName: parameter.name || `#${ordinal + 1}`,
        details: { dataType: parameter.dataType, ordinal },
        description: null,
        confidence: null,
        confidenceBasis: null,
        status: 'pending',
        evidence: [],
      });
    });

    for (const edge of object.relations) {
      items.push({
        itemKind: 'RELATION',
        itemName: itemRepository.relationItemName(edge),
        details: { fromColumn: edge.fromColumn, toTable: edge.toTable, toColumn: edge.toColumn, source: 'declared' },
        description: `${edge.fromColumn} references ${edge.toTable}.${edge.toColumn}`,
        confidence: 1,
        confidenceBasis: 'template',
        status: 'inferred',
        evidence: [{ basis: 'declared_foreign_key' }],
      });
    }

    const { changed, missingProfile } = await itemRepository.syncObjectItems({
      dataSourceId,
      objectType: object.objectType,
      objectName: object.objectName,
      definitionHash: object.definitionHash,
      importance: object.importance,
      outOfScope: object.outOfScope,
      runId: input.runId,
      items,
    });
    object.changed = changed;
    object.missingProfile = missingProfile;
    written += 1;
    if (written % 100 === 0) {
      await emit(`Harvest: stored ${written}/${harvested.length} object(s).`);
    }
  });

  const removed = await itemRepository.removeMissingObjects(dataSourceId, harvested);
  const changedCount = harvested.filter((object) => object.changed).length;
  await emit(`Harvest finished: ${harvested.length} object(s), ${changedCount} new or changed${removed > 0 ? `, ${removed} no longer in the database` : ''}.`);
  return harvested;
};

const objectDetails = (object: HarvestedObject): Record<string, unknown> => ({
  rowCount: object.rowCount,
  definition: object.definition,
  parentObject: object.parentObject,
  existingComment: object.comment,
  dependsOn: object.dependsOn,
  usedBy: object.usedBy,
  queryExecutions: object.queryExecutions,
});
