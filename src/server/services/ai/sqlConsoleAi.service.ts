import type { ChatMessage } from '../../../core/ai/IAiProvider';
import { aiManager } from '../../../core/ai/AiManager';
import { HttpError } from '../../errors/HttpError';
import { resolveFieldAssistChatModelId } from './fieldAssistModelResolver';
import { z } from 'zod';
import { completeDraftTask, routeDraftTask } from './localModels/structuredDraft';

/** #31 A5 — the answer's schema (structured output and repair rounds). */
const sqlConsoleAssistAnswerSchema = z.object({
  text: z.string(),
  commands: z.array(z.string()),
});
import { parseRemoteAssistResponse } from '../../../shared/lib/remoteAssist/parseRemoteAssistResponse';
import { validateExecuteDataSourceSql } from '../../../shared/lib/executeDataSourceQuery';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import type { SchemaFieldInfo } from '../../utils/dataSourceSchemaIntrospection';
import {
  SENSITIVE_COLUMN_PATTERN,
  buildScopedReferenceRowsSql,
  mapWithConcurrency,
  tokenizeIdentifier,
} from '../../utils/sqlSchemaSemantics';
import type { DataSourcesService } from '../data-sources.service';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentKnowledge, type DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import type { ChatWithToolsMessage } from '../../../core/ai/IAiProvider';
import {
  sqlConsoleToolsFor,
  checkSql,
  describeSqlCheck,
  knownObjectNames,
  linkSchema,
  runSqlConsoleTool,
  type QueryableObject,
  type SqlCheck,
  type SqlConsoleToolContext,
} from './sqlConsoleKnowledge';
import { describeVerifiedSqlExamples, findVerifiedSqlExamples, type VerifiedSqlExample } from './sqlConsoleVerifiedExamples';
import { listEdgeModels } from '../data-api/edgeModelStore';
import {
  maskPersonalValues,
  maskPersonalValuesInText,
  personalMaskContextFor,
  resolveModelPrivacyPolicy,
  type ModelPrivacyPolicy,
} from './privacy/cloudModelPrivacy';

const MAX_SNAPSHOT_CHARS = 4_000;
const MAX_HISTORY_ITEMS = 20;
const MAX_PROMPT_CHARS = 4_000;
const MAX_RESULT_PREVIEW_CHARS = 4_000;

/*
 * #112 Phase 5b — how many tables/views are shown before picking, how many picked ones get their
 * columns, and the knowledge confidence floor come from the data source's DB Enrichment settings
 * (`sqlConsole`). Below the threshold every object gets full columns: complete recall.
 */
const MAX_COLUMNS_PER_OBJECT = 40;
/** Caps concurrent column-introspection queries against the target DB when a schema is huge. */
const SCHEMA_INTROSPECTION_CONCURRENCY = 12;

/**
 * Any table that is the *target* of a foreign key is a lookup/reference table by definition -
 * that is what a foreign key means. If it is small and none of its columns look sensitive,
 * its actual rows (not just its schema) are fetched so the model never has to guess a code's
 * real-world meaning (e.g. a status/category/gender code table). This is schema-shape driven,
 * not tied to any specific table or column name.
 */
const MAX_REFERENCE_TABLE_ROWS = 30;
const MAX_REFERENCE_EDGES_SAMPLED = 25;

const buildSqlConsoleAssistSystemPrompt = (allowWrite: boolean): string => `You are a ${allowWrite ? "read-and-write" : "read-only"} SQL assistant inside the AppEndO SQL Console.
${allowWrite
    ? 'The operator has switched this session to read-and-write mode: SELECT / WITH / PRAGMA / EXPLAIN / CALL / EXEC / INSERT / UPDATE / DELETE / MERGE statements may run, and the console runs them without asking for confirmation first. Schema-changing DDL (CREATE / DROP / ALTER / TRUNCATE / GRANT / REVOKE) is still never allowed, no matter what - the console rejects it outright.'
    : 'The operator can only ever run SELECT / WITH / EXPLAIN statements and reporting PRAGMAs - the console rejects anything else, so never suggest CALL, EXEC, INSERT, UPDATE, DELETE, MERGE, SELECT INTO, or DDL.'}
You are given the target database dialect and a summary of its schema (tables/views with columns when known). Only reference tables and columns that appear in that summary; never invent names.
Reply with a single JSON object only, no markdown:
{"text":"short explanation for the operator","commands":["exact SQL statement"]}
Rules:
- Put explanation in text. Do not repeat the SQL inside text; it is rendered as a highlighted code block.
- commands are one or more complete, ready-to-run SQL statements for the target dialect. Usually a single statement is enough.
- Do not include a trailing semicolon or SQL comments.
- Write valid syntax for the stated dialect (e.g. LIMIT vs TOP vs FETCH FIRST, quoting style).
- The schema summary includes a "Relationships" list of real foreign keys (fromTable.fromColumn -> toTable.toColumn). Use those exact keys to JOIN; do not invent a join column that is not listed as a foreign key or a matching name.
- The schema summary may include "Reference data for <table>" lines with the small lookup table's actual rows (this only happens for tables that are foreign-key targets, small, and free of sensitive-looking columns). When a request implies filtering by a category/status/code that a reference table covers, look up the real row there and use its exact stored value - do not guess it.
- For anything else, you are not shown row data, so you cannot know the exact stored spelling/case/language of a value (e.g. how "male" might be stored: 'M', 'Male', ...). When the request implies filtering by such a value and no reference data covers it, either pick the most conventional-looking value and say in text that it is a best guess, or - if a wrong guess would likely return zero rows - propose a quick SELECT DISTINCT on the relevant column/table instead, and explain that a second, more specific request can follow once the operator sees the real values.
- If the schema summary does not include a table you would need, say so in text (name the table) and return an empty commands array instead of guessing.
- If no data source is connected, say so in text and return an empty commands array.
- If the current editor already has SQL and the request is a refinement of it, build on that SQL rather than starting over.
- Never reply with only a plan or a promise to act in a later turn (e.g. "next I will...", "continuing now...", "I'll build a dashboard with several parts"). You get exactly one turn per operator message, so commands must make real progress on the request right now, in this same reply - not describe what a future reply will do. Returning an empty commands array is only correct for the specific exceptions listed above (missing table, no data source, or an ambiguous write needing clarification).
- This console only ever displays plain tabular query results - it has no charts, graphs, or interactive dashboard UI. If the operator asks for something the console literally cannot render (a "dashboard", "chart", "visualization", etc.), say that plainly and specifically in text - do not silently reinterpret it or pretend you built it - then immediately offer the closest real equivalent as one or more separate SELECT statements (data sheets) in commands, with a short note on what each one shows.
- If a request has multiple parts (e.g. several metrics at once), put one complete SELECT per part in commands instead of narrating them - the console runs and displays each one as its own data sheet.${allowWrite ? `
- Since these statements run immediately with no confirmation step: never write an UPDATE or DELETE without a WHERE clause unless the operator explicitly asked to affect every row - a missing WHERE is almost always a mistake, not intent. State plainly in text what the statement will change (which rows, roughly how many if it can be inferred) before it runs. Prefer the narrowest statement that satisfies the request. If the request is ambiguous about scope (e.g. "remove the test orders" without saying which ones), ask a clarifying question in text and return an empty commands array rather than guessing at scope for a write.` : ''}`;

type AssistHistoryItem = {
  role: 'user' | 'assistant';
  content: string;
};

const normalizeHistory = (value: unknown): AssistHistoryItem[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: AssistHistoryItem[] = [];
  for (const entry of value.slice(-MAX_HISTORY_ITEMS)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as { role?: unknown; content?: unknown };
    if ((record.role !== 'user' && record.role !== 'assistant') || typeof record.content !== 'string') {
      continue;
    }
    const content = record.content.trim();
    if (!content) {
      continue;
    }
    items.push({ role: record.role, content });
  }
  return items;
};

const clipSnapshot = (value: unknown): string => {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.replace(/\0/g, '');
  if (trimmed.length <= MAX_SNAPSHOT_CHARS) {
    return trimmed;
  }
  return trimmed.slice(0, MAX_SNAPSHOT_CHARS);
};

const tokenizePrompt = (prompt: string): Set<string> => {
  const matches = prompt.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(matches);
};

const scoreObjectName = (name: string, promptTokens: Set<string>): number => {
  if (promptTokens.size === 0) {
    return 0;
  }
  let score = 0;
  for (const token of tokenizeIdentifier(name)) {
    if (token.length < 2) {
      continue;
    }
    if (promptTokens.has(token)) {
      score += 1;
      continue;
    }
    for (const promptToken of promptTokens) {
      if (promptToken.length >= 3 && (token.includes(promptToken) || promptToken.includes(token))) {
        score += 0.5;
        break;
      }
    }
  }
  return score;
};

type SchemaContext = {
  dialectLabel: string;
  schemaText: string;
  queryable: QueryableObject[];
  knowledgeByObject: Map<string, DbEnrichmentKnowledge>;
  /** How the tables shown with columns were picked. */
  linking: 'all' | 'index' | 'names';
};

const buildSchemaContext = async (
  dataSourcesService: DataSourcesService,
  dataSourceId: string,
  prompt: string,
  privacy: ModelPrivacyPolicy,
  settings: DbEnrichmentSettings,
): Promise<SchemaContext> => {
  const promptTokens = tokenizePrompt(prompt);
  const { rankingThreshold, objectsWithColumns, knowledgeMinConfidence, useIndex, termsInContext } = settings.sqlConsole;
  const sources = dataSourcesService.list({}).body.items;
  const source = sources.find((item) => item.id === dataSourceId);
  if (!source) {
    throw new HttpError(404, 'Data source not found.');
  }

  const catalog = (await dataSourcesService.listSchemaCatalog(dataSourceId)).body.catalog;
  const queryable: QueryableObject[] = [
    ...catalog.TABLE.map((name) => ({ name, objectType: 'TABLE' as const })),
    ...catalog.VIEW.map((name) => ({ name, objectType: 'VIEW' as const })),
  ];

  // #112 Phase 5b — the index finds the tables a question is about by words and meaning, and the
  // glossary terms it uses; without an index the names alone rank them, as before.
  const link = useIndex
    ? await linkSchema({ dataSourceId, prompt, queryable, termsInContext })
    : null;
  let linking: SchemaContext['linking'] = 'all';
  let withColumns = queryable;
  let omittedNames: string[] = [];
  if (queryable.length > rankingThreshold) {
    const ranked = queryable
      .map((item) => ({ item, score: scoreObjectName(item.name, promptTokens) }))
      .sort((left, right) => right.score - left.score);
    const byNames = ranked.filter((entry) => entry.score > 0).map((entry) => entry.item);
    if (link && link.ranked.length > 0) {
      // Index picks first; a table the question names that the index missed still gets in.
      const picked = new Map<string, QueryableObject>();
      for (const item of [...link.ranked, ...byNames]) {
        if (picked.size >= objectsWithColumns) break;
        picked.set(`${item.objectType}:${item.name}`, item);
      }
      withColumns = [...picked.values()];
      linking = 'index';
    } else {
      withColumns = (byNames.length > 0 ? byNames : ranked.map((entry) => entry.item)).slice(0, objectsWithColumns);
      linking = 'names';
    }
    const keep = new Set(withColumns.map((item) => `${item.objectType}:${item.name}`));
    omittedNames = queryable
      .filter((item) => !keep.has(`${item.objectType}:${item.name}`))
      .map((item) => item.name);
  }

  const [fieldEntries, relationLists] = await Promise.all([
    mapWithConcurrency(withColumns, SCHEMA_INTROSPECTION_CONCURRENCY, async (item) => {
      try {
        const fields = (await dataSourcesService.listObjectFields(dataSourceId, item.objectType, item.name)).body.items;
        return { item, fields };
      } catch {
        return { item, fields: [] as SchemaFieldInfo[] };
      }
    }),
    mapWithConcurrency(withColumns, SCHEMA_INTROSPECTION_CONCURRENCY, async (item) => {
      try {
        return (await dataSourcesService.listObjectRelations(dataSourceId, item.objectType, item.name)).body.data.relations;
      } catch {
        return [] as SchemaRelationEdge[];
      }
    }),
  ]);

  // Enrichment knowledge is a higher-trust layer in front of bare structure: when present at
  // decent confidence, its one-line "meaning" rides along the plain name:type column entry.
  // Structure (columns/types/PK) always still comes from live introspection above - enrichment
  // is never the source of truth for structure, only for meaning, so schema drift can't go stale.
  const MIN_KNOWLEDGE_CONFIDENCE = knowledgeMinConfidence;
  const knowledgeList = await dbEnrichmentRepository.listKnowledgeForDataSource(dataSourceId).catch((): DbEnrichmentKnowledge[] => []);
  const knowledgeByObject = new Map(knowledgeList.map((entry) => [`${entry.objectType}:${entry.objectName}`, entry]));

  const lines = fieldEntries.map(({ item, fields }) => {
    const knowledge = knowledgeByObject.get(`${item.objectType}:${item.name}`);
    const columnMeaningByName = new Map((knowledge?.columns ?? [])
      .filter((column) => column.confidence >= MIN_KNOWLEDGE_CONFIDENCE && column.meaning)
      .map((column) => [column.columnName, column.meaning]));

    const columns = fields
      .slice(0, MAX_COLUMNS_PER_OBJECT)
      .map((field) => {
        const base = `${field.name}${field.isPrimaryKey ? ' PK' : ''}:${field.dataType}`;
        const meaning = columnMeaningByName.get(field.name);
        return meaning ? `${base} — ${meaning}` : base;
      })
      .join(', ');
    const purpose = knowledge?.tableConfidence !== null
      && knowledge?.tableConfidence !== undefined
      && knowledge.tableConfidence >= MIN_KNOWLEDGE_CONFIDENCE
      && knowledge.tablePurpose
      ? ` — ${knowledge.tablePurpose}`
      : '';
    return columns ? `${item.objectType} ${item.name}${purpose} (${columns})` : `${item.objectType} ${item.name}${purpose}`;
  });

  const uniqueRelations = new Map<string, SchemaRelationEdge>();
  for (const edges of relationLists) {
    for (const edge of edges) {
      uniqueRelations.set(`${edge.fromTable}.${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`, edge);
    }
  }
  if (uniqueRelations.size > 0) {
    lines.push(`Relationships (foreign keys, use these exact columns to JOIN): ${[...uniqueRelations.keys()].sort().join('; ')}`);
  }

  const fieldsByTableName = new Map(fieldEntries.map(({ item, fields }) => [item.name, fields]));

  // #31 decision 17 — reference values only give the model context: a cloud model gets none
  // while "Send sample data to cloud models" is off.
  const referenceEdgeCandidates = !privacy.sampleDataAllowed ? [] : [...uniqueRelations.values()]
    .filter((edge) => {
      const targetFields = fieldsByTableName.get(edge.toTable);
      return Boolean(targetFields?.length) && !targetFields!.some((field) => SENSITIVE_COLUMN_PATTERN.test(field.name));
    })
    .slice(0, MAX_REFERENCE_EDGES_SAMPLED);

  const referenceDataLines = (await mapWithConcurrency(referenceEdgeCandidates, SCHEMA_INTROSPECTION_CONCURRENCY, async (edge) => {
    // Enrichment already resolved this exact FK column's values with a real value glossary -
    // skip the live sampling round trip entirely and use the stored answer.
    const sourceKnowledge = knowledgeByObject.get(`TABLE:${edge.fromTable}`) ?? knowledgeByObject.get(`VIEW:${edge.fromTable}`);
    const sourceColumnKnowledge = sourceKnowledge?.columns.find((column) => column.columnName === edge.fromColumn);
    if (
      sourceColumnKnowledge
      && sourceColumnKnowledge.confidence >= MIN_KNOWLEDGE_CONFIDENCE
      && sourceColumnKnowledge.valueGlossary?.length
    ) {
      return `Reference data for ${edge.toTable} (values used by ${edge.fromTable}.${edge.fromColumn}, from DB Enricher, use these exact stored values, do not guess): ${JSON.stringify(sourceColumnKnowledge.valueGlossary)}`;
    }

    const sampleSql = buildScopedReferenceRowsSql(source.type, edge, MAX_REFERENCE_TABLE_ROWS + 1);
    if (!sampleSql) {
      return null;
    }
    try {
      const rows = (await dataSourcesService.executeDataSourceQuery({ dataSourceId, sql: sampleSql })).body.data;
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_REFERENCE_TABLE_ROWS) {
        return null;
      }
      // #31 decision 27 — personal columns of the lookup table never reach a cloud model unmasked.
      const shownRows = privacy.local
        ? rows
        : maskPersonalValues(rows, personalMaskContextFor(listEdgeModels, { dataSourceId, objectName: edge.toTable }));
      return `Reference data for ${edge.toTable} (values used by ${edge.fromTable}.${edge.fromColumn}, use these exact stored values, do not guess): ${JSON.stringify(shownRows)}`;
    } catch {
      return null;
    }
  })).filter((line): line is string => line !== null);

  lines.push(...referenceDataLines);

  if (link && link.termLines.length > 0) {
    lines.push(`Business terms of this database (from DB Enrichment; use them to read the request): ${link.termLines.join(' | ')}`);
  }

  if (omittedNames.length > 0) {
    lines.push(`Other tables/views without columns shown here - mention one by name if you need it: ${omittedNames.join(', ')}`);
  }
  if (catalog.PROCEDURE.length > 0) {
    lines.push(`Procedures: ${catalog.PROCEDURE.join(', ')}`);
  }
  if (catalog.FUNCTION.length > 0) {
    lines.push(`Functions: ${catalog.FUNCTION.join(', ')}`);
  }

  return {
    dialectLabel: source.type,
    schemaText: lines.join('\n') || '(no tables or views found)',
    queryable,
    knowledgeByObject,
    linking,
  };
};

const TOOL_PHASE_SYSTEM = `You prepare an answer for the AppEndO SQL Console. Before the answer is written, look up what you need with the tools: search the documented knowledge for the tables and columns the request is about, describe a table you will use, sample the stored values of a column you will filter on, and check a draft statement with validate_sql. A verified example in the request that matches it is already the answer to follow; look up only what it does not settle. When a table, column or coded value the request depends on stays unclear after looking it up, and report_ambiguity is available, report it once for a person to answer, then go on with your best reading. Use few lookups. When you know enough, reply with one or two plain sentences on what you found (names, values, join keys) and no SQL.`;

const MAX_FINDINGS_CHARS = 8_000;

/**
 * #112 Phase 5b — up to the settings' number of steps, the chat model looks things up with the
 * tools; what it found goes into the answer's context. Any failure leaves the findings empty.
 */
const runToolPhase = async (input: {
  modelId: string;
  messages: ChatMessage[];
  context: SqlConsoleToolContext;
  maxSteps: number;
}): Promise<string> => {
  let provider;
  try {
    provider = aiManager.resolveModel(input.modelId).provider;
  } catch {
    return '';
  }
  if (!provider?.chatWithTools) return '';
  const conversation: ChatWithToolsMessage[] = [...input.messages];
  const findings: string[] = [];
  try {
    for (let step = 0; step < input.maxSteps; step += 1) {
      const result = await provider.chatWithTools(conversation, sqlConsoleToolsFor(input.context.settings), TOOL_PHASE_SYSTEM);
      const calls = result.toolCalls ?? [];
      if (calls.length === 0) {
        if (result.text?.trim()) findings.push(`Summary: ${result.text.trim()}`);
        break;
      }
      conversation.push({ role: 'assistant', content: result.text ?? '', toolCalls: calls, ...(result.providerContent ? { providerContent: result.providerContent } : {}) });
      for (const call of calls) {
        const output = await runSqlConsoleTool(input.context, call);
        conversation.push({ role: 'tool', toolCallId: call.id, name: call.name, content: output });
        findings.push(`${call.name}(${JSON.stringify(call.args)}):\n${output}`);
      }
    }
  } catch {
    // The answer is still written, from the schema summary alone or with what was found so far.
  }
  const text = findings.join('\n\n');
  return text.length > MAX_FINDINGS_CHARS ? `${text.slice(0, MAX_FINDINGS_CHARS)}…` : text;
};

export class SqlConsoleAiService {
  constructor(private readonly dataSourcesService: DataSourcesService) {}

  async assist(params: {
    prompt: unknown;
    dataSourceId?: unknown;
    sqlSnapshot?: unknown;
    previousResultPreview?: unknown;
    allowWrite?: unknown;
    modelId?: unknown;
    history?: unknown;
  }) {
    const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
    if (!prompt) {
      throw new HttpError(400, 'prompt is required.');
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
      throw new HttpError(400, `prompt exceeds ${MAX_PROMPT_CHARS} characters.`);
    }

    const settings = aiManager.getSettings();
    if (!settings?.enabled) {
      throw new HttpError(503, 'AI is disabled in platform settings.');
    }

    const requestedModelId = typeof params.modelId === 'string' ? params.modelId.trim() : '';
    const modelId = resolveFieldAssistChatModelId(settings, requestedModelId || undefined);
    if (!modelId) {
      throw new HttpError(400, 'No chat-capable AI model is configured.');
    }

    const dataSourceId = typeof params.dataSourceId === 'string' ? params.dataSourceId.trim() : '';
    const allowWrite = params.allowWrite === true;
    const enrichmentSettings = dataSourceId
      ? await dbEnrichmentRepository.getSettings(dataSourceId).catch(() => DEFAULT_DB_ENRICHMENT_SETTINGS)
      : null;

    const privacy = resolveModelPrivacyPolicy(settings, modelId);
    // #31 decision 27 — the operator's last result reaches a cloud model with personal values masked.
    const rawResultPreview = clipSnapshot(params.previousResultPreview).slice(0, MAX_RESULT_PREVIEW_CHARS);
    const previousResultPreview = privacy.local || !rawResultPreview
      ? rawResultPreview
      : maskPersonalValuesInText(rawResultPreview, personalMaskContextFor(listEdgeModels, dataSourceId ? { dataSourceId } : {}));

    const contentSections = ['Operator request:', prompt];
    if (previousResultPreview) {
      contentSections.unshift(
        'Result of the most recent query the operator ran (use these real values, do not re-guess them):',
        '```',
        previousResultPreview,
        '```',
        '',
      );
    }
    let schema: SchemaContext | null = null;
    let examples: VerifiedSqlExample[] = [];
    if (dataSourceId && enrichmentSettings) {
      schema = await buildSchemaContext(this.dataSourcesService, dataSourceId, prompt, privacy, enrichmentSettings);
      // #112 Phase 5c — verified queries of this data source, closest first, as examples.
      examples = await findVerifiedSqlExamples({ dataSourceId, prompt, settings: enrichmentSettings }).catch(() => []);
      if (examples.length > 0) {
        contentSections.unshift(describeVerifiedSqlExamples(examples), '');
      }
      const { dialectLabel, schemaText } = schema;
      contentSections.unshift(
        'Current editor SQL:',
        '```sql',
        clipSnapshot(params.sqlSnapshot) || '(empty)',
        '```',
        '',
      );
      contentSections.unshift(
        `Target database dialect: ${dialectLabel}`,
        'Schema summary:',
        schemaText,
        '',
      );
    } else {
      contentSections.unshift('No data source is connected for this query tab.', '');
    }

    const history = normalizeHistory(params.history);
    const messages: ChatMessage[] = [
      ...history.map((item) => ({ role: item.role, content: item.content })),
      { role: 'user', content: contentSections.join('\n') },
    ];

    const toolContext: SqlConsoleToolContext | null = schema && enrichmentSettings ? {
      dataSourcesService: this.dataSourcesService,
      dataSourceId,
      dialect: schema.dialectLabel,
      queryable: schema.queryable,
      allowWrite,
      privacy,
      settings: enrichmentSettings,
      knowledgeByObject: schema.knowledgeByObject,
      prompt,
      reportedQuestionIds: [],
    } : null;

    // #112 Phase 5b — lookups before the answer, when the settings allow them.
    let lookups = 0;
    if (toolContext && enrichmentSettings?.sqlConsole.tools) {
      const findings = await runToolPhase({ modelId, messages, context: toolContext, maxSteps: enrichmentSettings.sqlConsole.maxToolSteps });
      if (findings) {
        lookups = findings.split('\n\n').filter((part) => !part.startsWith('Summary:')).length;
        const last = messages[messages.length - 1];
        messages[messages.length - 1] = {
          ...last,
          content: `${last.content}\n\nWhat lookups found (use it to write correct SQL; do not repeat it in text). It never replaces the answer: still write the statement the request asks for, even when the sampled values suggest it would return no rows.\n${findings}`,
        };
      }
    }

    const route = routeDraftTask('sql-console-draft', modelId, requestedModelId, settings);
    const system = buildSqlConsoleAssistSystemPrompt(allowWrite);
    const draft = async (conversation: ChatMessage[]) => {
      const completion = await completeDraftTask({
        route,
        messages: conversation,
        system,
        schema: sqlConsoleAssistAnswerSchema,
        schemaName: 'sql_console_draft',
      });
      return { completion, parsed: parseRemoteAssistResponse(completion.text) };
    };

    // Without a connected source nothing can run; the check still withholds statements that write.
    const dataSourceType = schema?.dialectLabel ?? 'SQL Server';
    let { completion, parsed } = await draft(messages);
    let validCommands = parsed.commands.filter((command) => validateExecuteDataSourceSql(command, dataSourceType, { allowWrite }).ok);

    // #112 Phase 5b — every statement is checked without running it; a failed one goes back to
    // the model with the database's message, up to the settings' number of rounds.
    let checks: Array<SqlCheck & { command: string }> = [];
    if (toolContext && enrichmentSettings?.sqlConsole.validateSql) {
      const knownObjects = knownObjectNames(toolContext.queryable);
      const runChecks = async (commands: string[]) => Promise.all(commands.map(async (command) => ({
        command,
        ...(await checkSql({ dataSourcesService: this.dataSourcesService, dataSourceId, dialect: toolContext.dialect, sql: command, allowWrite, knownObjects })),
      })));
      checks = await runChecks(validCommands);
      let conversation = messages;
      for (let round = 0; round < enrichmentSettings.sqlConsole.repairRounds && checks.some((check) => !check.ok); round += 1) {
        const failures = checks.filter((check) => !check.ok).map((check) => `- ${check.command}\n  ${describeSqlCheck(check)}`).join('\n');
        conversation = [
          ...conversation,
          { role: 'assistant', content: completion.text },
          { role: 'user', content: `These statements failed the check before running:\n${failures}\nReturn the whole answer again with every statement fixed (same JSON shape). Use only tables and columns from the schema summary.` },
        ];
        ({ completion, parsed } = await draft(conversation));
        validCommands = parsed.commands.filter((command) => validateExecuteDataSourceSql(command, dataSourceType, { allowWrite }).ok);
        checks = await runChecks(validCommands);
      }
    }

    const droppedCount = parsed.commands.length - validCommands.length;
    const failedChecks = checks.filter((check) => !check.ok);
    const text = [
      droppedCount > 0 && validCommands.length === 0
        ? [parsed.text, 'The suggested SQL was not a read-only statement, so it was withheld.'].filter(Boolean).join('\n\n')
        : parsed.text,
      failedChecks.length > 0
        ? `Check before running: ${failedChecks.map((check) => describeSqlCheck(check)).join(' ')}`
        : '',
    ].filter(Boolean).join('\n\n');

    return {
      body: {
        text,
        commands: validCommands,
        modelId: completion.modelId,
        // #112 Phase 5b — how the tables were picked, the lookups made, and each statement's check.
        knowledge: schema ? {
          linking: schema.linking,
          lookups,
          examples: examples.map((example) => example.id),
          reportedQuestions: toolContext?.reportedQuestionIds ?? [],
        } : null,
        checks: checks.map((check) => ({ command: check.command, ok: check.ok, checked: check.checked, errors: check.errors })),
      },
    };
  }
}
