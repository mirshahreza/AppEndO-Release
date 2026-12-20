import type { ToolCall, ToolDefinition } from '../../../core/ai/IAiProvider';
import type { DbEnrichmentKnowledge, DbEnrichmentSearchHit, DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import { dbEnrichmentQuestionKindSchema } from '../../../shared/api/contracts/db-enrichment/question';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import { validateExecuteDataSourceSql } from '../../../shared/lib/executeDataSourceQuery';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import { SENSITIVE_COLUMN_PATTERN, buildFrequentValuesSql } from '../../utils/sqlSchemaSemantics';
import type { DataSourcesService } from '../data-sources.service';
import { searchDbEnrichmentIndex } from '../db-enrichment/dbEnrichmentIndex';
import { listEdgeModels } from '../data-api/edgeModelStore';
import { maskPersonalValues, personalMaskContextFor, type ModelPrivacyPolicy } from './privacy/cloudModelPrivacy';

/**
 * #112 Phase 5b — the SQL Console's assistant and the DB Enrichment knowledge: picking the tables a
 * question is about from the search index (schema linking), lookups the model may make before it
 * answers, and checking the SQL it suggests. Everything here only reads the customer database.
 */

export type QueryableObject = { name: string; objectType: 'TABLE' | 'VIEW' };

const objectKey = (objectType: string, name: string) => `${objectType}:${name}`;

export type SchemaLink = {
  /** Objects the index found, best first (only queryable ones). */
  ranked: QueryableObject[];
  /** Glossary terms matching the question, as lines for the model. */
  termLines: string[];
  mode: 'hybrid' | 'lexical';
};

/** A column hit counts a little less than a hit on its table. */
const COLUMN_HIT_SHARE = 0.9;
const LINK_SEARCH_LIMIT = 200;

/** Scores objects by the index hits on them and their columns. Exported for tests. */
export const rankObjectsFromHits = (hits: DbEnrichmentSearchHit[], queryable: QueryableObject[]): QueryableObject[] => {
  const byKey = new Map(queryable.map((item) => [objectKey(item.objectType, item.name), item]));
  const scores = new Map<string, number>();
  for (const hit of hits) {
    if (hit.kind === 'term' || !hit.objectType || !hit.objectName) continue;
    const key = objectKey(hit.objectType, hit.objectName);
    if (!byKey.has(key)) continue;
    const score = hit.kind === 'column' ? hit.score * COLUMN_HIT_SHARE : hit.score;
    scores.set(key, Math.max(scores.get(key) ?? 0, score));
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => byKey.get(key) as QueryableObject);
};

/** Finds the objects and glossary terms a question is about; null when the index has nothing. */
export const linkSchema = async (input: {
  dataSourceId: string;
  prompt: string;
  queryable: QueryableObject[];
  termsInContext: number;
}): Promise<SchemaLink | null> => {
  try {
    const result = await searchDbEnrichmentIndex({ dataSourceId: input.dataSourceId, q: input.prompt.slice(0, 500), limit: LINK_SEARCH_LIMIT });
    if (result.hits.length === 0) return null;
    const termLines = result.hits
      .filter((hit) => hit.kind === 'term')
      .slice(0, input.termsInContext)
      .map((hit) => hit.text);
    return { ranked: rankObjectsFromHits(result.hits, input.queryable), termLines, mode: result.mode };
  } catch {
    return null;
  }
};

// ── Checking SQL ────────────────────────────────────────────────────────────────────────────────

type SqlParser = {
  tableList(sql: string, options: { database: string }): string[];
};

const PARSER_DIALECT: Record<string, string> = {
  'SQL Server': 'transactsql',
  PostgreSQL: 'postgresql',
  MySQL: 'mysql',
  SQLite: 'sqlite',
};

type ParserModule = { Parser: new () => SqlParser };

/** One parser build per dialect, loaded on first use (each build is large). */
const PARSER_LOADERS: Record<string, () => Promise<unknown>> = {
  transactsql: () => import('node-sql-parser/build/transactsql'),
  postgresql: () => import('node-sql-parser/build/postgresql'),
  mysql: () => import('node-sql-parser/build/mysql'),
  sqlite: () => import('node-sql-parser/build/sqlite'),
};

const parsers = new Map<string, Promise<SqlParser>>();

const parserFor = (dialect: string): Promise<SqlParser> | null => {
  const database = PARSER_DIALECT[dialect];
  if (!database) return null;
  let parser = parsers.get(database);
  if (!parser) {
    parser = PARSER_LOADERS[database]().then((loaded) => {
      const module = loaded as ParserModule & { default?: ParserModule };
      const Parser = module.Parser ?? module.default?.Parser;
      return new Parser();
    });
    parser.catch(() => parsers.delete(database));
    parsers.set(database, parser);
  }
  return parser;
};

/** The EXPLAIN form of a read statement, per dialect; null where the console cannot explain one. */
export const explainSqlFor = (dialect: string, sql: string): string | null => {
  if (dialect === 'SQLite') return `EXPLAIN QUERY PLAN ${sql}`;
  if (dialect === 'SQL Server' || dialect === 'PostgreSQL' || dialect === 'MySQL') return `EXPLAIN ${sql}`;
  return null;
};

export type SqlCheck = {
  ok: boolean;
  /** explain: the database planned it; parse: only parsed (a write, or no EXPLAIN); none: not checked. */
  checked: 'explain' | 'parse' | 'none';
  errors: string[];
  /** Names the parser found that are not tables or views of the database (a CTE name is fine). */
  unknownTables: string[];
};

const bareName = (name: string): string => (name.split('.').pop() ?? name).replace(/^[[\]"`]+|[[\]"`]+$/g, '').toLowerCase();

/** Names a statement defines itself (CTEs), which are not tables of the database. */
const definedNames = (sql: string): Set<string> => new Set(
  [...sql.matchAll(/(?:\bwith\b|,)\s*([\p{L}_][\p{L}\p{N}_]*)\s*(?:\([^)]*\))?\s+as\s*\(/giu)].map((match) => match[1].toLowerCase()),
);

/**
 * Checks one statement without running it: the console's own read/write rule, the parser (syntax
 * and table names), then EXPLAIN on the database for a read. Procedures are never explained or run.
 */
export const checkSql = async (input: {
  dataSourcesService: DataSourcesService;
  dataSourceId: string;
  dialect: string;
  sql: string;
  allowWrite: boolean;
  knownObjects: ReadonlySet<string>;
}): Promise<SqlCheck> => {
  const sql = input.sql.trim().replace(/;+\s*$/, '');
  const rule = validateExecuteDataSourceSql(sql, { allowWrite: input.allowWrite });
  if (!rule.ok) return { ok: false, checked: 'none', errors: [rule.reason], unknownTables: [] };

  const errors: string[] = [];
  let unknownTables: string[] = [];
  let parsed = false;
  const pendingParser = parserFor(input.dialect);
  if (pendingParser) {
    try {
      const parser = await pendingParser;
      const own = definedNames(sql);
      unknownTables = [...new Set(parser.tableList(sql, { database: PARSER_DIALECT[input.dialect] })
        .map((entry) => entry.split('::').pop() ?? '')
        .filter(Boolean)
        .map(bareName))]
        .filter((name) => !own.has(name) && !input.knownObjects.has(name));
      parsed = true;
    } catch (error) {
      // The parser does not know every dialect feature: its error only counts when EXPLAIN cannot run.
      errors.push(`Syntax: ${(error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 300)}`);
    }
  }

  const isRoutineCall = /^\s*(call|exec|execute)\b/i.test(sql);
  const isRead = validateExecuteDataSourceSql(sql, { allowWrite: false }).ok && !isRoutineCall;
  const explain = isRead ? explainSqlFor(input.dialect, sql) : null;
  if (explain) {
    try {
      await input.dataSourcesService.executeDataSourceQuery({ dataSourceId: input.dataSourceId, sql: explain });
      return { ok: true, checked: 'explain', errors: [], unknownTables };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, checked: 'explain', errors: [`Database: ${message.slice(0, 500)}`], unknownTables };
    }
  }
  if (unknownTables.length > 0) errors.push(`Unknown table or view: ${unknownTables.join(', ')}`);
  if (!parsed && errors.length === 0) return { ok: true, checked: 'none', errors: [], unknownTables };
  return { ok: errors.length === 0, checked: 'parse', errors, unknownTables };
};

/** The check as a short line for the model or the operator. */
export const describeSqlCheck = (check: SqlCheck): string => (
  check.ok
    ? check.checked === 'explain' ? 'OK: the database accepted the plan.' : check.checked === 'parse' ? 'OK: parsed, names found.' : 'Not checked for this database.'
    : `Failed: ${check.errors.join(' | ')}`
);

// ── Lookups (model tools) ──────────────────────────────────────────────────────────────────────

export type SqlConsoleToolContext = {
  dataSourcesService: DataSourcesService;
  dataSourceId: string;
  dialect: string;
  queryable: QueryableObject[];
  allowWrite: boolean;
  privacy: ModelPrivacyPolicy;
  settings: DbEnrichmentSettings;
  knowledgeByObject: Map<string, DbEnrichmentKnowledge>;
  /** #112 Phase 5c — the operator's request, quoted in a reported ambiguity. */
  prompt?: string;
  /** Ids of the review questions this request raised (filled by report_ambiguity). */
  reportedQuestionIds?: number[];
};

export const SQL_CONSOLE_TOOLS: ToolDefinition[] = [
  {
    name: 'search_knowledge',
    description: 'Search the documented meaning of this database (tables, views, columns and business terms) by words and meaning, in any language. Use it to find which tables or columns a request is about.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What to look for, e.g. "customer invoices" or "delivery date".' },
        kinds: { type: 'array', items: { type: 'string', enum: ['object', 'column', 'term'] }, description: 'Keep only these kinds; omitted, all.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'describe_object',
    description: 'Describe one table or view: its columns with types and keys, foreign keys, and the documented meaning of the table, its columns and their coded values.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The table or view name exactly as in the schema.' } },
      required: ['name'],
    },
  },
  {
    name: 'sample_values',
    description: 'The most frequent stored values of one column with their counts, to use the exact stored spelling of a value in a filter. Not available for sensitive columns or when sample data may not be sent to this model.',
    parameters: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'The table or view name.' },
        column: { type: 'string', description: 'The column name.' },
      },
      required: ['table', 'column'],
    },
  },
  {
    name: 'validate_sql',
    description: 'Check one SQL statement without running it: syntax, table names, and the database plan (EXPLAIN). Use it before answering when unsure.',
    parameters: {
      type: 'object',
      properties: { sql: { type: 'string', description: 'One complete statement.' } },
      required: ['sql'],
    },
  },
];

/** #112 Phase 5c — a name the model cannot read becomes a DB Enrichment review question. */
export const REPORT_AMBIGUITY_TOOL: ToolDefinition = {
  name: 'report_ambiguity',
  description: 'Report a table, column or coded value whose meaning you cannot tell from the schema and the documented knowledge, so a person answers it in DB Enrichment review. Use it only for a real doubt that matters to the request; at most a few per request. It does not answer the request.',
  parameters: {
    type: 'object',
    properties: {
      table: { type: 'string', description: 'The table or view name exactly as in the schema.' },
      column: { type: 'string', description: 'The column, when the doubt is about one column or its values.' },
      kind: { type: 'string', enum: ['column_meaning', 'value_glossary', 'table_purpose', 'relation_intent'], description: 'What is unclear: a column, the meaning of its stored codes, the table, or what a link between tables means.' },
      question: { type: 'string', description: 'The question for a person, in English, one sentence.' },
      candidates: { type: 'array', items: { type: 'string' }, description: 'Possible answers you see, if any.' },
    },
    required: ['table', 'kind', 'question'],
  },
};

const MAX_REPORTED_PER_REQUEST = 3;

/** The lookups this data source's settings allow. */
export const sqlConsoleToolsFor = (settings: DbEnrichmentSettings): ToolDefinition[] => (
  settings.sqlConsole.reportAmbiguities ? [...SQL_CONSOLE_TOOLS, REPORT_AMBIGUITY_TOOL] : SQL_CONSOLE_TOOLS
);

const reportAmbiguity = async (context: SqlConsoleToolContext, args: Record<string, unknown>): Promise<string> => {
  if (!context.settings.sqlConsole.reportAmbiguities) return 'Reporting is turned off.';
  const reported = (context.reportedQuestionIds ??= []);
  if (reported.length >= MAX_REPORTED_PER_REQUEST) return 'Enough was reported for this request.';
  const item = findObject(context, args.table);
  if (!item) return `Unknown table or view "${String(args.table ?? '')}".`;
  const kind = dbEnrichmentQuestionKindSchema.safeParse(args.kind);
  if (!kind.success) return 'kind must be column_meaning, value_glossary, table_purpose or relation_intent.';
  const question = typeof args.question === 'string' ? args.question.trim().slice(0, 1000) : '';
  if (!question) return 'Give the question.';
  let columnName: string | null = null;
  const column = typeof args.column === 'string' ? args.column.trim() : '';
  if (column) {
    const fields = (await context.dataSourcesService.listObjectFields(context.dataSourceId, item.objectType, item.name)).body.items;
    const field = fields.find((entry) => entry.name.toLowerCase() === column.toLowerCase());
    if (!field) return `Unknown column "${column}" in ${item.name}.`;
    columnName = field.name;
  }
  if ((kind.data === 'column_meaning' || kind.data === 'value_glossary') && !columnName) return 'Give the column for this kind.';
  const candidates = Array.isArray(args.candidates)
    ? args.candidates.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0).map((entry) => entry.trim().slice(0, 200)).slice(0, 8)
    : [];
  const request = context.prompt?.trim();
  const { id, created } = await dbEnrichmentRepository.createQuestion({
    dataSourceId: context.dataSourceId,
    objectType: item.objectType,
    objectName: item.name,
    columnName,
    kind: kind.data,
    question,
    reason: [request ? `Unclear to the SQL Console assistant, asked: "${request.slice(0, 300)}"` : 'Unclear to the SQL Console assistant.'],
    candidates,
  });
  reported.push(id);
  return created ? 'Reported for review. Go on with your best reading.' : 'Already waiting for review. Go on with your best reading.';
};

const MAX_TOOL_RESULT_CHARS = 4000;
const clip = (text: string) => (text.length > MAX_TOOL_RESULT_CHARS ? `${text.slice(0, MAX_TOOL_RESULT_CHARS)}…` : text);

const findObject = (context: SqlConsoleToolContext, name: unknown): QueryableObject | null => {
  const wanted = typeof name === 'string' ? bareName(name.trim()) : '';
  if (!wanted) return null;
  return context.queryable.find((item) => item.name.toLowerCase() === wanted || bareName(item.name) === wanted) ?? null;
};

const describeObject = async (context: SqlConsoleToolContext, item: QueryableObject): Promise<string> => {
  const min = context.settings.sqlConsole.knowledgeMinConfidence;
  const [fields, relations] = await Promise.all([
    context.dataSourcesService.listObjectFields(context.dataSourceId, item.objectType, item.name).then((result) => result.body.items).catch(() => []),
    context.dataSourcesService.listObjectRelations(context.dataSourceId, item.objectType, item.name)
      .then((result) => result.body.data.relations).catch((): SchemaRelationEdge[] => []),
  ]);
  const knowledge = context.knowledgeByObject.get(objectKey(item.objectType, item.name));
  const columnKnowledge = new Map((knowledge?.columns ?? []).filter((column) => column.confidence >= min).map((column) => [column.columnName, column]));
  const lines = [`${item.objectType} ${item.name}`];
  if (knowledge?.tablePurpose && (knowledge.tableConfidence ?? 0) >= min) lines.push(`Purpose: ${knowledge.tablePurpose}`);
  for (const field of fields) {
    const known = columnKnowledge.get(field.name);
    const values = known?.valueGlossary?.length ? ` values: ${known.valueGlossary.map((entry) => `${entry.value}=${entry.meaning}`).join(', ')}` : '';
    lines.push(`- ${field.name}${field.isPrimaryKey ? ' PK' : ''}: ${field.dataType}${field.nullable ? ' null' : ''}${known?.meaning ? ` — ${known.meaning}` : ''}${values}`);
  }
  if (relations.length > 0) {
    lines.push(`Foreign keys: ${relations.map((edge) => `${edge.fromTable}.${edge.fromColumn} -> ${edge.toTable}.${edge.toColumn}`).join('; ')}`);
  }
  return lines.join('\n');
};

const sampleValues = async (context: SqlConsoleToolContext, args: Record<string, unknown>): Promise<string> => {
  if (!context.privacy.sampleDataAllowed) return 'Not available: sample data may not be sent to this model.';
  const item = findObject(context, args.table);
  if (!item) return `Unknown table or view "${String(args.table ?? '')}".`;
  const column = typeof args.column === 'string' ? args.column.trim() : '';
  const fields = (await context.dataSourcesService.listObjectFields(context.dataSourceId, item.objectType, item.name)).body.items;
  const field = fields.find((entry) => entry.name.toLowerCase() === column.toLowerCase());
  if (!field) return `Unknown column "${column}" in ${item.name}.`;
  if (SENSITIVE_COLUMN_PATTERN.test(field.name)) return `Not available: ${field.name} looks sensitive.`;
  const sql = buildFrequentValuesSql(context.dialect, item.name, field.name, context.settings.sqlConsole.sampleValuesLimit);
  if (!sql) return `Not available for the name ${item.name}.${field.name}.`;
  const rows = (await context.dataSourcesService.executeDataSourceQuery({ dataSourceId: context.dataSourceId, sql })).body.data;
  const shown = context.privacy.local
    ? rows
    : maskPersonalValues(rows, personalMaskContextFor(listEdgeModels, { dataSourceId: context.dataSourceId, objectName: item.name }));
  return `Most frequent values of ${item.name}.${field.name} (value, frequency): ${JSON.stringify(shown)}`;
};

/** Runs one lookup; any failure comes back as text, so the model can go on. */
export const runSqlConsoleTool = async (context: SqlConsoleToolContext, call: ToolCall): Promise<string> => {
  try {
    if (call.name === 'search_knowledge') {
      const query = typeof call.args.query === 'string' ? call.args.query : '';
      if (!query.trim()) return 'Give a query.';
      const kinds = Array.isArray(call.args.kinds)
        ? call.args.kinds.filter((kind): kind is 'object' | 'column' | 'term' => kind === 'object' || kind === 'column' || kind === 'term')
        : undefined;
      const result = await searchDbEnrichmentIndex({ dataSourceId: context.dataSourceId, q: query.slice(0, 500), limit: 15, ...(kinds?.length ? { kinds } : {}) });
      if (result.hits.length === 0) return 'Nothing found in the documented knowledge.';
      return clip(result.hits.map((hit) => `[${hit.kind}] ${hit.text}`).join('\n'));
    }
    if (call.name === 'describe_object') {
      const item = findObject(context, call.args.name);
      return item ? clip(await describeObject(context, item)) : `Unknown table or view "${String(call.args.name ?? '')}".`;
    }
    if (call.name === 'sample_values') {
      return clip(await sampleValues(context, call.args));
    }
    if (call.name === 'validate_sql') {
      const sql = typeof call.args.sql === 'string' ? call.args.sql : '';
      if (!sql.trim()) return 'Give one SQL statement.';
      const check = await checkSql({
        dataSourcesService: context.dataSourcesService,
        dataSourceId: context.dataSourceId,
        dialect: context.dialect,
        sql,
        allowWrite: context.allowWrite,
        knownObjects: knownObjectNames(context.queryable),
      });
      return describeSqlCheck(check);
    }
    if (call.name === 'report_ambiguity') {
      return await reportAmbiguity(context, call.args);
    }
    return `Unknown tool "${call.name}".`;
  } catch (error) {
    return `The lookup failed: ${error instanceof Error ? error.message : String(error)}`;
  }
};

export const knownObjectNames = (queryable: QueryableObject[]): Set<string> => new Set(queryable.map((item) => bareName(item.name)));
