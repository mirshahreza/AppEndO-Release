import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import type {
  DbEnrichmentConfidenceBasis,
  DbEnrichmentRelationMethod,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import { mapWithConcurrency } from '../../utils/sqlSchemaSemantics';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentRelationDetails } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { HarvestedObject } from './dbEnrichmentHarvest';
import { buildInclusionProbeSql, isComparableType, toHarvestDialect } from './dbEnrichmentHarvestSql';
import type { DbEnrichmentProbeRunner } from './dbEnrichmentProbe';
import { scanDefinition } from './dbEnrichmentSqlScan';
import * as queryPatternRepository from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { QueryPattern } from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';

/**
 * #112 Phase 2 — Relate: relations the database does not declare. Candidates come from column and
 * key names (customer_id → customers.id) and from equality joins in view, procedure, function and
 * trigger definitions. A read-only probe checks each candidate: the share of the source column's
 * distinct values found in the target key. A candidate the probe rejects is dropped; one no probe
 * could check stands only with low confidence (name) or the definition's word (join).
 *
 * #112 Phase 6 — joins real queries make, read from the database's query log, are candidates too:
 * one that ran often enough stands on its own, a probe below the ratio still rejects it.
 */

export type RelationCandidate = SchemaRelationEdge & {
  methods: Set<DbEnrichmentRelationMethod>;
  /**
   * A name match through the target's table name (customer_id → customers.id) is evidence by
   * itself; one through the key name alone (customer_code → products.customer_code) is not, and
   * stands only when a probe confirms it.
   */
  keyNameOnly?: boolean;
  /** #112 Phase 6 — how the query log saw the join: total runs, query shapes, and one shape as an example. */
  queryLog?: { executions: number; shapes: number; example: string };
};

const lower = (value: string): string => value.toLowerCase();
const squash = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const edgeKey = (edge: SchemaRelationEdge): string => [edge.fromTable, edge.fromColumn, edge.toTable, edge.toColumn].map(lower).join('|');

/** customers, base_customers, customer: every name a column could use for the table. */
export const tableNameVariants = (tableName: string): string[] => {
  const variants = new Set<string>();
  const parts = lower(tableName).split('_').filter(Boolean);
  for (let start = 0; start < parts.length; start += 1) {
    const base = parts.slice(start).join('_');
    variants.add(base);
    if (base.endsWith('ies') && base.length > 4) variants.add(`${base.slice(0, -3)}y`);
    if (base.endsWith('es') && base.length > 3) variants.add(base.slice(0, -2));
    if (base.endsWith('s') && base.length > 2) variants.add(base.slice(0, -1));
  }
  return [...variants].map(squash).filter(Boolean);
};

const typeFamily = (dataType: string): 'number' | 'guid' | 'text' | 'other' => {
  if (/uniqueidentifier|uuid|guid/i.test(dataType)) return 'guid';
  if (/int|numeric|decimal|number|serial/i.test(dataType)) return 'number';
  if (/char|text|string/i.test(dataType)) return 'text';
  return 'other';
};

type KeyedTable = { object: HarvestedObject; key: { name: string; dataType: string } };

/** In-scope tables with a single-column primary key, the only targets a relation is inferred to. */
const keyedTables = (objects: HarvestedObject[]): Map<string, KeyedTable> => {
  const result = new Map<string, KeyedTable>();
  for (const object of objects) {
    if (object.objectType !== 'TABLE' || object.outOfScope) continue;
    const keys = object.columns.filter((column) => column.isPrimaryKey);
    if (keys.length === 1) result.set(lower(object.objectName), { object, key: { name: keys[0].name, dataType: keys[0].dataType } });
  }
  return result;
};

const singleKeyOf = (object: HarvestedObject): string | null => {
  const keys = object.columns.filter((column) => column.isPrimaryKey);
  return keys.length === 1 ? keys[0].name : null;
};

type NameMatch = { target: KeyedTable; keyNameOnly: boolean; variantLength: number };

const sharedPrefixLength = (a: string, b: string): number => {
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  return index;
};

/**
 * customer_id → customers.id; a non-generic key name (customer_code) also matches by itself. When
 * a column matches several tables, the best match stays: through the table name before the key
 * name alone, then the longer (more specific) table name, then the table whose name shares the
 * longest start with the column's own table (direct_message_attachments → direct_message_messages).
 */
export const findNameCandidates = (objects: HarvestedObject[]): RelationCandidate[] => {
  const targets = keyedTables(objects);
  const byVariant = new Map<string, NameMatch[]>();
  const add = (name: string, match: NameMatch) => {
    const list = byVariant.get(name) ?? [];
    const existing = list.find((entry) => entry.target === match.target);
    if (!existing) list.push(match);
    else if (existing.keyNameOnly && !match.keyNameOnly) Object.assign(existing, match);
    else if (existing.keyNameOnly === match.keyNameOnly && match.variantLength > existing.variantLength) existing.variantLength = match.variantLength;
    byVariant.set(name, list);
  };
  for (const target of targets.values()) {
    const keyName = squash(target.key.name);
    for (const variant of tableNameVariants(target.object.objectName)) {
      add(keyName.startsWith(variant) ? keyName : `${variant}${keyName}`, { target, keyNameOnly: false, variantLength: variant.length });
    }
    if (keyName !== 'id' && keyName.length > 3) add(keyName, { target, keyNameOnly: true, variantLength: 0 });
  }
  const score = (match: NameMatch, sourceTable: string): number => (
    (match.keyNameOnly ? 0 : 1_000_000) + match.variantLength * 1000 + sharedPrefixLength(lower(sourceTable), lower(match.target.object.objectName))
  );
  const candidates: RelationCandidate[] = [];
  for (const object of objects) {
    if (object.objectType !== 'TABLE' || object.outOfScope) continue;
    const declared = new Set(object.relations.map((edge) => lower(edge.fromColumn)));
    const ownKey = singleKeyOf(object);
    for (const column of object.columns) {
      if (declared.has(lower(column.name)) || (ownKey && lower(ownKey) === lower(column.name))) continue;
      if (!isComparableType(column.dataType)) continue;
      const matches = (byVariant.get(squash(column.name)) ?? []).filter((match) => (
        match.target.object !== object
        && typeFamily(column.dataType) === typeFamily(match.target.key.dataType)
        && typeFamily(column.dataType) !== 'other'
      ));
      if (matches.length === 0) continue;
      const best = Math.max(...matches.map((match) => score(match, object.objectName)));
      for (const match of matches.filter((entry) => score(entry, object.objectName) === best)) {
        candidates.push({
          fromTable: object.objectName,
          fromColumn: column.name,
          toTable: match.target.object.objectName,
          toColumn: match.target.key.name,
          methods: new Set(['name']),
          ...(match.keyNameOnly ? { keyNameOnly: true } : {}),
        });
      }
    }
  }
  return candidates;
};

type Join = { leftTable: string; leftColumn: string; rightTable: string; rightColumn: string };

/**
 * One equality join between two in-scope tables, pointed from the non-key side to the
 * single-column key; null when neither or both sides are the key, types differ, or a declared
 * foreign key already covers the column.
 */
const orientJoin = (
  join: Join,
  tables: Map<string, HarvestedObject>,
  method: DbEnrichmentRelationMethod,
): RelationCandidate | null => {
  const left = tables.get(lower(join.leftTable));
  const right = tables.get(lower(join.rightTable));
  if (!left || !right || left.outOfScope || right.outOfScope) return null;
  const leftColumn = left.columns.find((column) => lower(column.name) === lower(join.leftColumn));
  const rightColumn = right.columns.find((column) => lower(column.name) === lower(join.rightColumn));
  if (!leftColumn || !rightColumn) return null;
  const leftIsKey = lower(singleKeyOf(left) ?? '') === lower(leftColumn.name);
  const rightIsKey = lower(singleKeyOf(right) ?? '') === lower(rightColumn.name);
  if (leftIsKey === rightIsKey) return null;
  const [from, fromColumn, to, toColumn] = rightIsKey
    ? [left, leftColumn, right, rightColumn]
    : [right, rightColumn, left, leftColumn];
  if (typeFamily(fromColumn.dataType) !== typeFamily(toColumn.dataType)) return null;
  if (from.relations.some((edge) => lower(edge.fromColumn) === lower(fromColumn.name))) return null;
  return {
    fromTable: from.objectName,
    fromColumn: fromColumn.name,
    toTable: to.objectName,
    toColumn: toColumn.name,
    methods: new Set([method]),
  };
};

const tablesByName = (objects: HarvestedObject[]): Map<string, HarvestedObject> => (
  new Map(objects.filter((object) => object.objectType === 'TABLE').map((object) => [lower(object.objectName), object]))
);

/** Equality joins in definitions, pointed from the non-key side to the single-column key. */
export const findDefinitionCandidates = (objects: HarvestedObject[]): RelationCandidate[] => {
  const tables = tablesByName(objects);
  const candidates = new Map<string, RelationCandidate>();
  for (const object of objects) {
    if (!object.definition || object.objectType === 'TABLE') continue;
    for (const join of scanDefinition(object.definition).joins) {
      const candidate = orientJoin(join, tables, 'definition');
      if (candidate) candidates.set(edgeKey(candidate), candidate);
    }
  }
  return [...candidates.values()];
};

const EXAMPLE_CHARS = 400;

/**
 * #112 Phase 6 — equality joins the query log saw, pointed like definition joins. A join counts
 * once it ran at least `minExecutions` times over all the query shapes that make it; the most run
 * shape is kept as the example.
 */
export const findQueryLogCandidates = (
  objects: HarvestedObject[],
  patterns: QueryPattern[],
  minExecutions: number,
): RelationCandidate[] => {
  const tables = tablesByName(objects);
  const candidates = new Map<string, RelationCandidate & { queryLog: NonNullable<RelationCandidate['queryLog']>; best: number }>();
  for (const pattern of patterns) {
    const seen = new Set<string>();
    for (const join of pattern.joins) {
      const candidate = orientJoin(join, tables, 'query_log');
      if (!candidate) continue;
      const key = edgeKey(candidate);
      if (seen.has(key)) continue;
      seen.add(key);
      const existing = candidates.get(key);
      if (!existing) {
        candidates.set(key, {
          ...candidate,
          queryLog: { executions: pattern.executions, shapes: 1, example: pattern.queryText.slice(0, EXAMPLE_CHARS) },
          best: pattern.executions,
        });
        continue;
      }
      existing.queryLog.executions += pattern.executions;
      existing.queryLog.shapes += 1;
      if (pattern.executions > existing.best) {
        existing.best = pattern.executions;
        existing.queryLog.example = pattern.queryText.slice(0, EXAMPLE_CHARS);
      }
    }
  }
  return [...candidates.values()]
    .filter((candidate) => candidate.queryLog.executions >= minExecutions)
    .map(({ best: _best, ...candidate }) => candidate);
};

/** Name and definition candidates of the same edge become one, with both methods. */
export const mergeCandidates = (lists: RelationCandidate[][]): RelationCandidate[] => {
  const merged = new Map<string, RelationCandidate>();
  for (const candidate of lists.flat()) {
    const key = edgeKey(candidate);
    const existing = merged.get(key);
    if (existing) {
      candidate.methods.forEach((method) => existing.methods.add(method));
      if (!candidate.keyNameOnly) delete existing.keyNameOnly;
      if (candidate.queryLog) existing.queryLog = candidate.queryLog;
    } else {
      merged.set(key, { ...candidate, methods: new Set(candidate.methods) });
    }
  }
  return [...merged.values()];
};

export type RelationDecision = {
  accepted: boolean;
  basis: DbEnrichmentConfidenceBasis;
  inclusionRatio: number | null;
};

/**
 * What the evidence supports: a probe below the ratio rejects; without a probe the method decides,
 * and a match through the key name alone is dropped (it needs a probe to stand).
 */
export const decideRelation = (
  methods: Set<DbEnrichmentRelationMethod>,
  inclusionRatio: number | null,
  settings: DbEnrichmentSettings,
  keyNameOnly = false,
): RelationDecision => {
  const weight = settings.confidenceByBasis;
  // The strongest basis the methods give on their own (a join seen in definitions or real queries).
  const joinBases: DbEnrichmentConfidenceBasis[] = [
    ...(methods.has('definition') ? ['definition_join' as const] : []),
    ...(methods.has('query_log') ? ['query_log_join' as const] : []),
  ];
  const strongest = (bases: DbEnrichmentConfidenceBasis[]): DbEnrichmentConfidenceBasis => (
    bases.reduce((best, basis) => (weight[basis] > weight[best] ? basis : best))
  );
  if (inclusionRatio !== null) {
    if (inclusionRatio < settings.relations.minInclusionRatio) return { accepted: false, basis: 'unresolved', inclusionRatio };
    return { accepted: true, basis: strongest(['value_inclusion_probe', ...joinBases]), inclusionRatio };
  }
  if (joinBases.length > 0) return { accepted: true, basis: strongest(joinBases), inclusionRatio: null };
  return keyNameOnly
    ? { accepted: false, basis: 'unresolved', inclusionRatio: null }
    : { accepted: true, basis: 'name_pattern_only', inclusionRatio: null };
};

const readCount = (row: Record<string, unknown> | undefined, key: string): number | null => {
  const value = row?.[key] ?? row?.[key.toUpperCase()];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
};

export type RelateResult = {
  /** Accepted inferred edges per source table (lower-case name), for the describe stage. */
  byTable: Map<string, SchemaRelationEdge[]>;
  accepted: number;
  rejected: number;
};

export const relateDataSource = async (input: {
  dataSourceId: string;
  sourceType: string;
  objects: HarvestedObject[];
  mode: 'incremental' | 'full';
  settings: DbEnrichmentSettings;
  runId: number;
  probes: DbEnrichmentProbeRunner;
  emit: (message: string) => Promise<void>;
}): Promise<RelateResult> => {
  const { settings, objects } = input;
  const dialect = toHarvestDialect(input.sourceType);
  const queryPatterns = settings.queryLog.enabled && settings.relations.inferFromQueryLog
    ? await queryPatternRepository.listQueryPatterns(input.dataSourceId)
    : [];
  const candidates = mergeCandidates([
    settings.relations.inferFromNames ? findNameCandidates(objects) : [],
    settings.relations.inferFromDefinitions ? findDefinitionCandidates(objects) : [],
    findQueryLogCandidates(objects, queryPatterns, settings.relations.minQueryLogExecutions),
  ]);

  // A stored ratio is reused while neither table changed; a full run measures again.
  const stored = new Map<string, number | null>();
  for (const item of await itemRepository.listItemsForDataSource(input.dataSourceId, { kinds: ['RELATION'], objectTypes: ['TABLE'] })) {
    const details = item.details as Partial<DbEnrichmentRelationDetails>;
    if (details.source !== 'inferred' || !details.fromColumn || !details.toTable || !details.toColumn) continue;
    stored.set(edgeKey({ fromTable: item.objectName, fromColumn: details.fromColumn, toTable: details.toTable, toColumn: details.toColumn }), details.inclusionRatio ?? null);
  }
  const changed = new Set(objects.filter((object) => object.changed).map((object) => lower(object.objectName)));
  const byName = new Map(objects.filter((object) => object.objectType === 'TABLE').map((object) => [lower(object.objectName), object]));

  if (candidates.length > 0) await input.emit(`Relate: ${candidates.length} candidate relation(s) to check.`);
  let probed = 0;
  const decided = await mapWithConcurrency(candidates, input.settings.probes.concurrency, async (candidate) => {
    const key = edgeKey(candidate);
    const reuse = input.mode !== 'full' && stored.has(key) && stored.get(key) !== null
      && !changed.has(lower(candidate.fromTable)) && !changed.has(lower(candidate.toTable));
    let ratio: number | null = reuse ? stored.get(key) ?? null : null;
    if (!reuse && input.probes.enabled && dialect) {
      const sql = buildInclusionProbeSql(dialect, candidate, settings.relations.probeDistinctValues);
      const rows = sql ? await input.probes.run(sql) : null;
      const checked = readCount(rows?.[0], 'checked');
      const missing = readCount(rows?.[0], 'missing') ?? 0;
      if (checked !== null && checked > 0) ratio = Math.max(0, (checked - missing) / checked);
      probed += 1;
      if (probed % 50 === 0) await input.emit(`Relate: probed ${probed}/${candidates.length} candidate(s).`);
    }
    return { candidate, decision: decideRelation(candidate.methods, ratio, settings, candidate.keyNameOnly) };
  });

  // One column points at one table: when names match several, the best-supported one stays.
  const bestByColumn = new Map<string, { candidate: RelationCandidate; decision: RelationDecision }>();
  for (const entry of decided) {
    if (!entry.decision.accepted) continue;
    const columnKey = `${lower(entry.candidate.fromTable)}|${lower(entry.candidate.fromColumn)}`;
    const current = bestByColumn.get(columnKey);
    const score = (value: typeof entry) => settings.confidenceByBasis[value.decision.basis] + (value.decision.inclusionRatio ?? 0) / 100;
    if (!current || score(entry) > score(current)) bestByColumn.set(columnKey, entry);
  }

  const relations = [...bestByColumn.values()].map(({ candidate, decision }) => {
    const source = byName.get(lower(candidate.fromTable));
    const methods = [...candidate.methods].sort();
    const ratioNote = decision.inclusionRatio === null ? 'no probe' : `${Math.round(decision.inclusionRatio * 1000) / 10}% of sampled values found`;
    return {
      objectName: source?.objectName ?? candidate.fromTable,
      importance: source?.importance ?? null,
      definitionHash: source?.definitionHash ?? null,
      item: {
        itemKind: 'RELATION' as const,
        itemName: itemRepository.relationItemName(candidate),
        details: {
          fromColumn: candidate.fromColumn,
          toTable: candidate.toTable,
          toColumn: candidate.toColumn,
          source: 'inferred',
          methods,
          inclusionRatio: decision.inclusionRatio,
        } satisfies DbEnrichmentRelationDetails,
        description: `${candidate.fromColumn} references ${candidate.toTable}.${candidate.toColumn}`,
        confidence: settings.confidenceByBasis[decision.basis],
        confidenceBasis: decision.basis,
        status: 'inferred' as const,
        evidence: [
          ...methods.map((method) => (
            method === 'name'
              ? { basis: 'name_match' }
              : method === 'definition'
                ? { basis: 'definition_join' }
                : {
                  basis: 'query_log_join',
                  note: `${candidate.queryLog?.executions ?? 0} run(s) in ${candidate.queryLog?.shapes ?? 0} query shape(s), e.g. ${candidate.queryLog?.example ?? ''}`,
                }
          )),
          { basis: decision.inclusionRatio === null ? 'no_probe' : 'value_inclusion_probe', note: ratioNote },
        ],
      },
    };
  });

  const sync = await itemRepository.syncInferredRelations({ dataSourceId: input.dataSourceId, runId: input.runId, relations });
  const byTable = new Map<string, SchemaRelationEdge[]>();
  for (const { candidate } of bestByColumn.values()) {
    const list = byTable.get(lower(candidate.fromTable)) ?? [];
    list.push({ fromTable: candidate.fromTable, fromColumn: candidate.fromColumn, toTable: candidate.toTable, toColumn: candidate.toColumn });
    byTable.set(lower(candidate.fromTable), list);
  }
  const rejected = decided.filter((entry) => !entry.decision.accepted).length;
  await input.emit(`Relate finished: ${relations.length} inferred relation(s) (${sync.created} new, ${sync.removed} no longer found), ${rejected} candidate(s) rejected for lack of evidence.`);
  return { byTable, accepted: relations.length, rejected };
};
