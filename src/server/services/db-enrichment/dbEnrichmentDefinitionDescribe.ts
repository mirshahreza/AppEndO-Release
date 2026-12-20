import { z } from 'zod';
import type {
  DbEnrichmentDefinitionInsight,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import type { DraftTaskRoute } from '../ai/localModels/draftTasks';
import { completeDraftTask } from '../ai/localModels/structuredDraft';
import { isAiBudgetExceededError } from '../../../core/ai/usage/aiUsageMeter';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { HarvestedObject } from './dbEnrichmentHarvest';
import { buildOneRowProbeSql, toHarvestDialect } from './dbEnrichmentHarvestSql';
import type { DbEnrichmentProbeRunner } from './dbEnrichmentProbe';
import { scanDefinition } from './dbEnrichmentSqlScan';

/**
 * #112 Phase 2 — Describe from a definition: views, procedures, functions and triggers. What the
 * object reads and writes is computed from its source text; the model writes the summary, the
 * output, the rules, when to use it, an example call, view filters and the meaning of each
 * parameter (or view column). Verify: every object the model names must exist (grounding); a
 * description that names an unknown object is kept for review at a discounted confidence. A view
 * is also run once as a read-only one-row probe. Procedures and functions are never executed.
 */

export const KNOWLEDGE_LANGUAGE_NAMES: Record<DbEnrichmentSettings['knowledgeLanguage'], string> = {
  en: 'English',
  fa: 'Persian',
  ar: 'Arabic',
};

const definitionAnswerSchema = z.object({
  summary: z.string().min(1),
  output: z.string().optional(),
  rules: z.array(z.string()).optional(),
  filters: z.array(z.string()).optional(),
  whenToUse: z.string().optional(),
  exampleCall: z.string().optional(),
  parameters: z.array(z.object({ name: z.string(), meaning: z.string() })).optional(),
  columns: z.array(z.object({ columnName: z.string(), meaning: z.string() })).optional(),
  objectsMentioned: z.array(z.string()).optional(),
});
export type DefinitionAnswer = z.infer<typeof definitionAnswerSchema>;

const buildSystemPrompt = (language: DbEnrichmentSettings['knowledgeLanguage']): string => `You document one database object (a view, stored procedure, function or trigger) from its source text.
Write every summary, output, rule, filter, whenToUse and meaning in ${KNOWLEDGE_LANGUAGE_NAMES[language]}. Keep SQL identifiers as they are.

Reply with a single JSON object only, no markdown:
{"summary":"what the object is for, one or two sentences","output":"what it returns or changes","rules":["business rules the code enforces"],"filters":["for a view: the conditions that limit its rows"],"whenToUse":"when someone should use this object","exampleCall":"one example statement that uses it","parameters":[{"name":"@p","meaning":"..."}],"columns":[{"columnName":"...","meaning":"..."}],"objectsMentioned":["every table, view, procedure or function your answer refers to"]}

Rules:
- Describe only what the source text shows. Never invent tables, columns or parameters.
- parameters: only the parameters listed under "Parameters", by their exact names.
- columns: only for a view, only the columns listed under "View columns needing a meaning".
- exampleCall: for a procedure an EXEC/CALL with sample arguments, for a function a SELECT that calls it, for a view a SELECT from it; omit it for a trigger.
- objectsMentioned: list exact object names; leave out temp tables (#t) and variables (@v).
- Keep every field short; rules and filters at most 8 entries each.`;

const extractJson = (text: string): unknown => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
};

export type DefinitionDescribeContext = {
  dataSourceId: string;
  runId: number;
  sourceType: string;
  /** The run's models, cheapest first (#112 Phase 2 routing); one route without routing. */
  ladder: DraftTaskRoute[];
  settings: DbEnrichmentSettings;
  mode: 'incremental' | 'full';
  /** Every object of the data source by lower-case name, for grounding and lineage. */
  objectsByName: Map<string, HarvestedObject>;
  /** Known purpose of an object by lower-case name, given to the model as context. */
  purposeByName: Map<string, string>;
  probes: DbEnrichmentProbeRunner;
  needsDescription: (item: DbEnrichmentItem) => boolean;
  emit: (message: string) => Promise<void>;
  /** For tests: replaces the model call. */
  ask?: (system: string, userContent: string, route: DraftTaskRoute) => Promise<DefinitionAnswer | null>;
};

const askModel = async (
  ctx: DefinitionDescribeContext,
  route: DraftTaskRoute,
  system: string,
  userContent: string,
): Promise<DefinitionAnswer | null> => {
  if (ctx.ask) return ctx.ask(system, userContent, route);
  const completion = await completeDraftTask({
    route,
    messages: [{ role: 'user', content: userContent }],
    system,
    schema: definitionAnswerSchema,
    schemaName: 'definition_description',
  });
  if (completion.fellBack) await ctx.emit(`Local model ${route.modelId} could not answer; used ${completion.modelId}.`);
  const parsed = definitionAnswerSchema.safeParse(completion.value ?? extractJson(completion.text));
  return parsed.success ? parsed.data : null;
};

const stripMarker = (name: string): string => name.replace(/^@/, '').toLowerCase();

/** Names the answer uses that are not objects of the database (temp tables and variables aside). */
export const findUngroundedNames = (answer: DefinitionAnswer, objectsByName: Map<string, unknown>): string[] => {
  const named = new Set<string>();
  for (const name of answer.objectsMentioned ?? []) {
    const last = name.split('.').pop()?.replace(/[[\]"`]/g, '').trim();
    if (last && !last.startsWith('#') && !last.startsWith('@')) named.add(last);
  }
  if (answer.exampleCall) {
    const scan = scanDefinition(answer.exampleCall);
    for (const name of [...scan.reads, ...scan.writes]) named.add(name);
    const exec = /\b(?:exec(?:ute)?|call)\s+(?:[\w[\]"`]+\.)*\[?"?`?([\w$#]+)/i.exec(answer.exampleCall);
    if (exec) named.add(exec[1]);
  }
  return [...named].filter((name) => !objectsByName.has(name.toLowerCase()));
};

const resolveNames = (names: string[], objectsByName: Map<string, HarvestedObject>): string[] => {
  const result = new Map<string, string>();
  for (const name of names) {
    const object = objectsByName.get(name.toLowerCase());
    if (object) result.set(object.objectName.toLowerCase(), object.objectName);
  }
  return [...result.values()];
};

export type DefinitionDescribeResult = { described: boolean; grounded: boolean; itemsWritten: number; columnsWritten?: number; summary?: string };

export const describeFromDefinition = async (
  ctx: DefinitionDescribeContext,
  object: HarvestedObject,
): Promise<DefinitionDescribeResult> => {
  const { settings } = ctx;
  if (!object.definition) return { described: false, grounded: true, itemsWritten: 0 };
  const items = await itemRepository.listItemsForObject(ctx.dataSourceId, object.objectType, object.objectName);
  const objectItem = items.find((item) => item.itemKind === 'OBJECT');
  const parameterItems = items.filter((item) => item.itemKind === 'PARAMETER');
  const columnItems = object.objectType === 'VIEW' ? items.filter((item) => item.itemKind === 'COLUMN') : [];
  const wantsObject = Boolean(objectItem && ctx.needsDescription(objectItem));
  const wantedParameters = parameterItems.filter(ctx.needsDescription);
  const wantedColumns = columnItems.filter(ctx.needsDescription);
  if (!wantsObject && wantedParameters.length === 0 && wantedColumns.length === 0) {
    return { described: false, grounded: true, itemsWritten: 0 };
  }

  const scan = scanDefinition(object.definition);
  const reads = resolveNames(scan.reads, ctx.objectsByName);
  const writes = resolveNames(scan.writes, ctx.objectsByName);
  const truncated = object.definition.length > settings.describe.maxDefinitionChars;
  const definitionText = truncated ? object.definition.slice(0, settings.describe.maxDefinitionChars) : object.definition;
  const contextLines = [...new Set([...reads, ...writes])].slice(0, 40).map((name) => {
    const target = ctx.objectsByName.get(name.toLowerCase());
    const columns = target?.columns.slice(0, 40).map((column) => `${column.name}${column.isPrimaryKey ? ' PK' : ''}:${column.dataType}`).join(', ');
    const purpose = ctx.purposeByName.get(name.toLowerCase());
    return `- ${name} (${target?.objectType ?? 'OBJECT'})${purpose ? `: ${purpose}` : ''}${columns ? ` [${columns}]` : ''}`;
  });

  const userContent = [
    `Dialect: ${ctx.sourceType}`,
    `Object: ${object.objectName} (${object.objectType})`,
    object.parentObject ? `Fires on table: ${object.parentObject}` : '',
    `Parameters: ${object.parameters.map((parameter) => `${parameter.name}:${parameter.dataType}`).join(', ') || '(none)'}`,
    object.objectType === 'VIEW' ? `View columns needing a meaning: ${wantedColumns.map((item) => item.itemName).join(', ') || '(none)'}` : '',
    `Reads: ${reads.join(', ') || '(none found)'}`,
    `Writes: ${writes.join(', ') || '(none found)'}`,
    'Objects it uses, for context:',
    contextLines.join('\n') || '(none)',
    truncated ? `Source text (only the first ${settings.describe.maxDefinitionChars} characters; the rest was cut):` : 'Source text:',
    definitionText,
  ].filter(Boolean).join('\n');

  // #112 Phase 2 routing: a long definition starts one step up; a failed check climbs one step.
  const { routing } = settings;
  const system = buildSystemPrompt(settings.knowledgeLanguage);
  const parameterByName = new Map(parameterItems.map((item) => [stripMarker(item.itemName), item]));
  const ungroundedOf = (candidate: DefinitionAnswer): string[] => {
    const unknownParameters = (candidate.parameters ?? [])
      .filter((entry) => !parameterByName.has(stripMarker(entry.name)))
      .map((entry) => entry.name);
    return [...new Set([...findUngroundedNames(candidate, ctx.objectsByName), ...unknownParameters])];
  };
  let step = ctx.ladder.length > 1 && object.definition.length >= routing.heavyDefinitionChars ? 1 : 0;
  const ask = async (): Promise<DefinitionAnswer | null> => {
    try {
      return await askModel(ctx, ctx.ladder[step], system, userContent);
    } catch (error) {
      if (isAiBudgetExceededError(error) || !routing.upgradeOnInvalid || step + 1 >= ctx.ladder.length) throw error;
      return null;
    }
  };
  let answer = await ask();
  if (!answer && routing.upgradeOnInvalid && step + 1 < ctx.ladder.length) {
    await ctx.emit(`"${object.objectName}": model ${ctx.ladder[step].modelId} gave no usable answer; asked ${ctx.ladder[step + 1].modelId}.`);
    step += 1;
    answer = await ask();
  }
  if (!answer) {
    await ctx.emit(`"${object.objectName}": the model gave no usable description.`);
    return { described: false, grounded: true, itemsWritten: 0 };
  }
  let ungrounded = ungroundedOf(answer);
  if (ungrounded.length > 0 && routing.upgradeOnUngrounded && step + 1 < ctx.ladder.length) {
    await ctx.emit(`"${object.objectName}": model ${ctx.ladder[step].modelId} named objects that do not exist; asked ${ctx.ladder[step + 1].modelId}.`);
    step += 1;
    const retry = await ask();
    const retryUngrounded = retry ? ungroundedOf(retry) : null;
    if (retry && retryUngrounded && retryUngrounded.length < ungrounded.length) {
      answer = retry;
      ungrounded = retryUngrounded;
    }
  }
  const grounded = ungrounded.length === 0;
  const base = settings.confidenceByBasis.definition_read;
  const confidence = Number((grounded ? base : base * settings.describe.groundingFailureDiscount).toFixed(4));
  const status = grounded ? 'inferred' as const : 'needs-review' as const;
  const evidence = [{
    basis: 'definition_read',
    ...(truncated ? { note: 'definition truncated' } : {}),
  }, ...(grounded ? [] : [{ basis: 'grounding_failed', note: `names not in the database: ${ungrounded.join(', ').slice(0, 400)}` }])];

  let probe: DbEnrichmentDefinitionInsight['probe'];
  const dialect = toHarvestDialect(ctx.sourceType);
  if (object.objectType === 'VIEW' && ctx.probes.enabled && dialect) {
    const sql = buildOneRowProbeSql(dialect, object.objectName);
    if (sql) probe = (await ctx.probes.run(sql)) ? 'ok' : 'failed';
  }

  const insight: DbEnrichmentDefinitionInsight = {
    reads,
    writes,
    ...(answer.output ? { output: answer.output } : {}),
    rules: (answer.rules ?? []).slice(0, 8),
    filters: object.objectType === 'VIEW' ? (answer.filters ?? []).slice(0, 8) : [],
    ...(answer.whenToUse ? { whenToUse: answer.whenToUse } : {}),
    ...(answer.exampleCall && object.objectType !== 'TRIGGER' ? { exampleCall: answer.exampleCall } : {}),
    grounded,
    ungroundedNames: ungrounded,
    ...(truncated ? { truncated: true } : {}),
    ...(probe ? { probe } : {}),
  };

  const target = { dataSourceId: ctx.dataSourceId, objectType: object.objectType, objectName: object.objectName, runId: ctx.runId };
  let itemsWritten = 0;
  if (objectItem) {
    // The insight is structure-plus-meaning: it is refreshed even when a person wrote the summary.
    if (wantsObject) {
      await itemRepository.updateItemMeaning({
        ...target, itemKind: 'OBJECT', itemName: '',
        description: answer.summary, confidence, confidenceBasis: 'definition_read', status, evidence,
        detailsPatch: { definitionInsight: insight },
      });
      itemsWritten += 1;
    } else {
      await itemRepository.patchItemDetails(ctx.dataSourceId, object.objectType, object.objectName, [
        { itemKind: 'OBJECT', itemName: '', patch: { definitionInsight: insight } },
      ]);
    }
  }
  const wantedParameterKeys = new Set(wantedParameters.map((item) => stripMarker(item.itemName)));
  for (const entry of answer.parameters ?? []) {
    const item = parameterByName.get(stripMarker(entry.name));
    if (!item || !wantedParameterKeys.has(stripMarker(item.itemName)) || !entry.meaning.trim()) continue;
    await itemRepository.updateItemMeaning({
      ...target, itemKind: 'PARAMETER', itemName: item.itemName,
      description: entry.meaning, confidence, confidenceBasis: 'definition_read', status, evidence,
    });
    itemsWritten += 1;
  }
  let columnsWritten = 0;
  const wantedColumnNames = new Map(wantedColumns.map((item) => [item.itemName.toLowerCase(), item]));
  for (const entry of answer.columns ?? []) {
    const item = wantedColumnNames.get(entry.columnName.toLowerCase());
    if (!item || !entry.meaning.trim()) continue;
    await itemRepository.updateItemMeaning({
      ...target, itemKind: 'COLUMN', itemName: item.itemName,
      description: entry.meaning, confidence, confidenceBasis: 'definition_read', status, evidence,
    });
    itemsWritten += 1;
    columnsWritten += 1;
  }
  if (!grounded) await ctx.emit(`"${object.objectName}": the description names objects that do not exist (${ungrounded.slice(0, 5).join(', ')}); kept for review.`);
  return { described: true, grounded, itemsWritten, columnsWritten, ...(wantsObject && grounded ? { summary: answer.summary } : {}) };
};
