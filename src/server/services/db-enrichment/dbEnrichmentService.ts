import { aiManager } from '../../../core/ai/AiManager';
import { HttpError } from '../../errors/HttpError';
import { resolveFieldAssistChatModelId } from '../ai/fieldAssistModelResolver';
import { z } from 'zod';
import type { DraftTaskRoute } from '../ai/localModels/draftTasks';
import { completeDraftTask, routeDraftTask } from '../ai/localModels/structuredDraft';
import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import type { AiSettings } from '../../../shared/api/contracts/ai/types';
import {
  SENSITIVE_COLUMN_PATTERN,
  buildScopedReferenceRowsSql,
  mapWithConcurrency,
} from '../../utils/sqlSchemaSemantics';
import type { DataSourcesService } from '../data-sources.service';
import type { EdgeDbQueryFn } from '../server-function.service';
import { getEdgeModelStudioMetaBySchemaKey } from '../data-api/edgeModelStudioMetaStore';
import { readModelStoryFromExtensions } from '../../../shared/lib/edgeModelStory';
import { dispatchNotificationForRole } from '../notifications/notificationDispatch';
import type {
  DbEnrichmentColumnProfile,
  DbEnrichmentConfidenceBasis,
  DbEnrichmentQuestion,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import type { DbEnrichmentJobEnvelope } from '../../domain/jobs/jobTypes';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentColumnDetails, DbEnrichmentItem } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import { listEdgeModels } from '../data-api/edgeModelStore';
import {
  isPersonalColumn,
  maskPersonalValues,
  personalMaskContextFor,
  resolveModelPrivacyPolicy,
} from '../ai/privacy/cloudModelPrivacy';
import { harvestDataSource, type HarvestedObject } from './dbEnrichmentHarvest';
import { profileDataSource } from './dbEnrichmentProfile';
import { DbEnrichmentResourceTracker } from './dbEnrichmentResources';
import { computeDbEnrichmentMetrics } from './dbEnrichmentMetrics';
import { DbEnrichmentProbeRunner } from './dbEnrichmentProbe';
import { relateDataSource } from './dbEnrichmentRelations';
import { orderForDescribe } from './dbEnrichmentOrdering';
import { KNOWLEDGE_LANGUAGE_NAMES, describeFromDefinition } from './dbEnrichmentDefinitionDescribe';
import { organizeDataSource } from './dbEnrichmentDomains';
import { buildDbEnrichmentDocumentation } from './dbEnrichmentDocumentation';
import { translateDocumentation } from './dbEnrichmentTranslation';
import { indexDataSource } from './dbEnrichmentIndex';
import { suggestVerifiedQueries } from './dbEnrichmentQuerySuggestions';
import { listVerifiedQueries } from '../../domain/verified-queries/verifiedQueryRepository';
import { buildModelLadder, modelPrice } from './dbEnrichmentModelRouting';
import { isAiBudgetExceededError, runWithAiUsageContext } from '../../../core/ai/usage/aiUsageMeter';
import { groupAiUsageByRunAndModel } from '../../domain/ai/aiUsageRepository';
import { microsToAmount } from '../../../shared/api/contracts/ai/aiCost';
import type { DbEnrichmentModelUsage, DbEnrichmentPauseReason, DbEnrichmentRunLimits } from '../../../shared/api/contracts/db-enrichment';

type GroundTruth = {
  columnNotes: Map<string, string>;
  tablePurpose: string | null;
};

const resolveGroundTruth = (dataSourceId: string, objectType: 'TABLE' | 'VIEW', objectName: string): GroundTruth => {
  const meta = getEdgeModelStudioMetaBySchemaKey({ dataSourceId, objectType, objectName });
  const columnNotes = new Map<string, string>();
  if (meta) {
    for (const column of meta.columnMeta) {
      const note = column.developerNotes?.trim() || column.displayLabel?.trim();
      if (note) {
        columnNotes.set(column.columnName, note);
      }
    }
  }
  const story = meta ? readModelStoryFromExtensions(meta.extensions) : '';
  return { columnNotes, tablePurpose: story || null };
};

const buildSystemPrompt = (language: DbEnrichmentSettings['knowledgeLanguage']): string => `You are a database documentation assistant helping build a schema knowledge base.
You will be given one table's structure, its relationships, column statistics and - for some columns - real sample data.
Write every tablePurpose, meaning, reasoning and ambiguityReason in ${KNOWLEDGE_LANGUAGE_NAMES[language]}.

For each column, think it through first: consider the column name, its data type, any relationship, its statistics and any sample values, then decide whether you can confidently state its real-world meaning.

Reply with a single JSON object only, no markdown:
{"tablePurpose":"one sentence describing what this table is for","columns":[{"columnName":"...","reasoning":"one short sentence of your reasoning","meaning":"one short sentence","valueGlossary":[{"value":"...","meaning":"..."}],"ambiguous":false,"ambiguityReason":"..."}]}

Rules:
- Only include entries for the columns explicitly listed as "Columns needing your help" - never for columns only shown for context.
- valueGlossary is optional: include it only when you were given real sample values for that column, and only map values that were actually shown to you - never invent values.
- Set ambiguous:true, with a one-sentence ambiguityReason, when ANY of the following apply - do not guess past these rules:
  - No sample data was given for the column and its name, type and statistics do not make the meaning reasonably clear.
  - Sample values were given but there were fewer than 2 distinct values, or the values are opaque codes/numbers with no textual or contextual hint to their meaning.
  - The column name is generic (e.g. "type", "status", "flag", "code") and the given context is not enough to be sure which specific meaning applies.
  - You are not at least 80% confident in the meaning you would otherwise state.
- Otherwise set ambiguous:false.
- Keep every meaning and every reasoning to one short sentence.

A non-FK column's sample, when shown, lists its most frequent values as "value×count" (e.g. "1×8000, 2×150"), with a note on whether that's the complete set of distinct values or just the most common ones among more.
Statistics, when shown, are in brackets: category, distinct values and null share in a sample of rows, and value patterns found (email, mobile, national_id, persian_date, ...).

Example:
Input: "Table: orders (TABLE)\\nAll columns: id PK:int, customer_id:int, status:int, created_at:datetime\\nColumns needing your help (with any sample data available):\\n- status (int) [code, 3 distinct, 0% null]: [1×450, 2×12, 3×3] (complete set of distinct values)"
Output: {"tablePurpose":"Stores customer purchase orders.","columns":[{"columnName":"status","reasoning":"status is a generic name and only raw integer codes were shown with no labels, so the specific meaning of each code cannot be determined.","meaning":"","ambiguous":true,"ambiguityReason":"Only opaque integer codes were sampled with no labels indicating what each value represents."}]}`;

type LlmColumnResult = {
  columnName?: unknown;
  meaning?: unknown;
  valueGlossary?: unknown;
  ambiguous?: unknown;
  ambiguityReason?: unknown;
};

type LlmTableResult = {
  tablePurpose?: unknown;
  columns?: unknown;
};

const parseLlmTableResult = (raw: string): LlmTableResult => {
  try {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) {
      return {};
    }
    const parsed = JSON.parse(raw.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? parsed as LlmTableResult : {};
  } catch {
    return {};
  }
};

type FrequentValueRow = { value: unknown; frequency: unknown };

type CandidateColumn = {
  name: string;
  dataType: string;
  profile?: DbEnrichmentColumnProfile;
  /** Set when this column is a foreign key and its target table's values were sampled. */
  fkGlossarySample?: unknown[];
  fkTargetTable?: string;
  /** Set when a non-FK column's most frequent values were sampled, each with its row count. */
  distinctValueSample?: FrequentValueRow[];
  /** True when distinctValueSample was capped - more distinct values exist beyond the ones shown. */
  distinctValueSampleTruncated?: boolean;
  /** #112 Phase 3 — what a reviewer said when asking the engine to try again. */
  hint?: string;
};

const formatProfile = (profile: DbEnrichmentColumnProfile | undefined): string => {
  if (!profile) return '';
  const parts: string[] = [profile.category];
  if (profile.distinctCount !== null) parts.push(`${profile.distinctCount} distinct`);
  if (profile.nullRatio !== null) parts.push(`${Math.round(profile.nullRatio * 100)}% null`);
  if (profile.patterns.length > 0) parts.push(`patterns: ${profile.patterns.join('/')}`);
  return ` [${parts.join(', ')}]`;
};

/** Renders one candidate's sample for the prompt: FK rows as-is, frequent-value samples as "value×count" with a completeness note. */
const formatCandidateSample = (candidate: CandidateColumn): string => {
  if (candidate.fkGlossarySample) {
    return JSON.stringify(candidate.fkGlossarySample);
  }
  if (candidate.distinctValueSample) {
    const formatted = candidate.distinctValueSample
      .map((row) => `${JSON.stringify(row.value)}×${row.frequency}`)
      .join(', ');
    const coverage = candidate.distinctValueSampleTruncated
      ? 'showing only the most frequent values - more distinct values exist beyond these'
      : 'complete set of distinct values';
    return `[${formatted}] (${coverage})`;
  }
  return '(no sample available)';
};

/** #31 A5 — the answer's schema: structured output, and repair rounds from the model profile. */
const enrichmentAnswerSchema = z.object({
  tablePurpose: z.string().optional(),
  columns: z.array(z.object({
    columnName: z.string(),
    reasoning: z.string().optional(),
    meaning: z.string(),
    valueGlossary: z.array(z.object({ value: z.string(), meaning: z.string() })).optional(),
    ambiguous: z.boolean(),
    ambiguityReason: z.string().optional(),
  })).min(1),
});

type EnrichmentEmit = (message: string) => Promise<void>;

/**
 * Which model enriches, its prompt, and where a fallback from the routed local model is written.
 * `upgrade` is the next model of the run's ladder (#112 Phase 2 routing), asked when this one fails
 * a check the settings name.
 */
type EnrichmentModel = {
  route: DraftTaskRoute;
  system: string;
  emit?: EnrichmentEmit;
  upgrade?: EnrichmentModel;
  upgradeOnInvalid?: boolean;
  upgradeOnDisagreement?: boolean;
};

/** The model chain of a ladder: each step knows the next one. */
const buildEnrichmentModel = (
  ladder: DraftTaskRoute[],
  system: string,
  settings: DbEnrichmentSettings,
  emit?: EnrichmentEmit,
): EnrichmentModel => ladder.reduceRight<EnrichmentModel | undefined>((upgrade, route) => ({
  route,
  system,
  emit,
  upgrade,
  upgradeOnInvalid: settings.routing.upgradeOnInvalid,
  upgradeOnDisagreement: settings.routing.upgradeOnDisagreement,
}), undefined)!;

/**
 * One LLM call for a batch. A reply that is not valid JSON with a non-empty "columns" array gets
 * the repair rounds of the model profile; a routed local model that still fails hands the batch
 * once to the run's model, and the run log says so. An answer that still fails, or a failed call,
 * goes to the next model of the ladder when the settings allow it.
 */
const callEnrichmentModel = async (model: EnrichmentModel, userContent: string): Promise<LlmTableResult> => {
  const canUpgrade = Boolean(model.upgrade && model.upgradeOnInvalid);
  let completion: Awaited<ReturnType<typeof completeDraftTask>>;
  try {
    completion = await completeDraftTask({
      route: model.route,
      messages: [{ role: 'user', content: userContent }],
      system: model.system,
      schema: enrichmentAnswerSchema,
      schemaName: 'table_enrichment',
    });
  } catch (error) {
    if (!canUpgrade || isAiBudgetExceededError(error)) throw error;
    await model.emit?.(`Model ${model.route.modelId} failed (${error instanceof Error ? error.message.slice(0, 200) : 'error'}); asked ${model.upgrade!.route.modelId}.`);
    return callEnrichmentModel(model.upgrade!, userContent);
  }
  if (completion.fellBack) {
    await model.emit?.(`Local model ${model.route.modelId} could not answer; used ${completion.modelId} for this batch.`);
  }
  if (!completion.valid && canUpgrade) {
    await model.emit?.(`Model ${completion.modelId} gave no valid answer; asked ${model.upgrade!.route.modelId}.`);
    return callEnrichmentModel(model.upgrade!, userContent);
  }
  return parseLlmTableResult(completion.text);
};

type ColumnVote = {
  ambiguous: boolean;
  meaning: string;
  ambiguityReason?: string;
  valueGlossary?: Array<{ value: string; meaning: string }>;
  /** True once reconciled, when the column only resolved via the tie-break pass rather than immediate agreement. */
  resolvedViaTieBreak?: boolean;
};

const toColumnVote = (entry: LlmColumnResult | undefined): ColumnVote => {
  if (!entry) {
    return { ambiguous: true, meaning: '' };
  }
  return {
    ambiguous: entry.ambiguous === true,
    meaning: typeof entry.meaning === 'string' ? entry.meaning : '',
    ambiguityReason: typeof entry.ambiguityReason === 'string' ? entry.ambiguityReason.trim() || undefined : undefined,
    valueGlossary: Array.isArray(entry.valueGlossary)
      ? (entry.valueGlossary as Array<{ value?: unknown; meaning?: unknown }>)
        .filter((item) => typeof item.value !== 'undefined' && typeof item.meaning === 'string')
        .map((item) => ({ value: String(item.value), meaning: String(item.meaning) }))
      : undefined,
  };
};

const findColumnEntry = (pass: LlmTableResult, columnName: string): LlmColumnResult | undefined => (
  Array.isArray(pass.columns)
    ? (pass.columns as LlmColumnResult[]).find((column) => (
      column && typeof column === 'object' && column.columnName === columnName
    ))
    : undefined
);

const extractTablePurpose = (passes: LlmTableResult[]): string | undefined => {
  for (const pass of passes) {
    if (typeof pass.tablePurpose === 'string' && pass.tablePurpose.trim()) {
      return pass.tablePurpose.trim();
    }
  }
  return undefined;
};

const tokenizeMeaning = (text: string): Set<string> => (
  new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 2))
);

/**
 * Two "not ambiguous" votes can still describe genuinely different things. This is a cheap
 * word-overlap proxy (Jaccard) for agreement, not real semantic similarity, but it catches
 * outright divergent answers.
 */
export const meaningsAgree = (a: string, b: string, threshold: number): boolean => {
  const tokensA = tokenizeMeaning(a);
  const tokensB = tokenizeMeaning(b);
  if (tokensA.size === 0 || tokensB.size === 0) {
    return tokensA.size === tokensB.size;
  }
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return intersection / union >= threshold;
};

type VoteRules = { threshold: number; passes: number };

/** Largest group of votes whose meanings all agree with a common anchor vote (N is small). */
const largestAgreeingCluster = (votes: ColumnVote[], rules: VoteRules): ColumnVote[] => {
  let best: ColumnVote[] = votes.slice(0, 1);
  for (const anchor of votes) {
    const cluster = votes.filter((vote) => meaningsAgree(anchor.meaning, vote.meaning, rules.threshold));
    if (cluster.length > best.length) {
      best = cluster;
    }
  }
  return best;
};

/** Votes that agree on the meaning text can still map the same sampled value to different labels. */
const hasConflictingValueGlossary = (votes: ColumnVote[], rules: VoteRules): boolean => {
  const withGlossary = votes.filter((vote) => vote.valueGlossary && vote.valueGlossary.length > 0);
  for (let i = 0; i < withGlossary.length; i += 1) {
    for (let j = i + 1; j < withGlossary.length; j += 1) {
      for (const entry of withGlossary[i].valueGlossary!) {
        const match = withGlossary[j].valueGlossary!.find((candidate) => candidate.value === entry.value);
        if (match && !meaningsAgree(entry.meaning, match.meaning, rules.threshold)) {
          return true;
        }
      }
    }
  }
  return false;
};

/** Reconciles N independent votes for one column: a "not ambiguous" cluster that agrees on meaning and glossary needs a strict majority. */
const reconcileColumnVotes = (votes: ColumnVote[], rules: VoteRules): ColumnVote => {
  const notAmbiguousVotes = votes.filter((vote) => !vote.ambiguous);
  const bestCluster = largestAgreeingCluster(notAmbiguousVotes, rules);
  const isMajority = bestCluster.length > votes.length / 2;
  const valueConflict = isMajority && hasConflictingValueGlossary(bestCluster, rules);

  if (isMajority && !valueConflict) {
    return { ...bestCluster[0], resolvedViaTieBreak: votes.length > rules.passes };
  }

  const allAmbiguous = notAmbiguousVotes.length === 0;
  const semanticDisagreement = !allAmbiguous && notAmbiguousVotes.length > 1 && bestCluster.length <= 1;
  const reasoned = votes.find((vote) => vote.ambiguityReason);
  return {
    ambiguous: true,
    meaning: bestCluster[0]?.meaning ?? '',
    ambiguityReason: valueConflict
      ? 'The agreed-upon meaning is consistent, but the sampled values were mapped to conflicting labels across attempts, so it needs human confirmation.'
      : allAmbiguous
        ? (reasoned?.ambiguityReason ?? 'The assistant could not confidently determine this column\'s meaning.')
        : semanticDisagreement
          ? 'Repeated attempts to determine this column\'s meaning produced different, disagreeing answers, so it needs human confirmation.'
          : 'Repeated attempts to determine this column\'s meaning did not agree with each other, so it needs human confirmation.',
    valueGlossary: reasoned?.valueGlossary ?? votes.find((vote) => vote.valueGlossary)?.valueGlossary,
  };
};

/** A column is "tied" when passes split on the ambiguous flag, describe different things, or conflict on glossary labels. */
const isTied = (votes: ColumnVote[], rules: VoteRules): boolean => {
  const notAmbiguousVotes = votes.filter((vote) => !vote.ambiguous);
  if (notAmbiguousVotes.length === 0 || notAmbiguousVotes.length === votes.length) {
    if (notAmbiguousVotes.length <= 1) {
      return false;
    }
    const cluster = largestAgreeingCluster(notAmbiguousVotes, rules);
    return cluster.length < notAmbiguousVotes.length || hasConflictingValueGlossary(cluster, rules);
  }
  return true;
};

/**
 * Runs one column batch through N independent calls (the settings' self-consistency passes) and
 * reconciles per column; columns where passes disagree get one shared tie-break call.
 */
const resolveColumnBatch = async (
  model: EnrichmentModel,
  rules: VoteRules,
  userContent: string,
  batch: CandidateColumn[],
): Promise<{ tablePurpose?: string; results: Map<string, ColumnVote> }> => {
  const initialPasses = await Promise.all(
    Array.from({ length: rules.passes }, () => callEnrichmentModel(model, userContent)),
  );

  let tablePurpose = extractTablePurpose(initialPasses);

  const voteMap = new Map<string, ColumnVote[]>();
  for (const candidate of batch) {
    voteMap.set(candidate.name, initialPasses.map((pass) => toColumnVote(findColumnEntry(pass, candidate.name))));
  }

  const tiedColumns = batch.filter((candidate) => isTied(voteMap.get(candidate.name)!, rules));
  if (tiedColumns.length > 0) {
    // #112 Phase 2 — passes that disagree are settled by the next, stronger model when allowed.
    const tieBreaker = model.upgradeOnDisagreement && model.upgrade ? model.upgrade : model;
    const tieBreakPass = await callEnrichmentModel(tieBreaker, userContent);
    if (!tablePurpose) {
      tablePurpose = extractTablePurpose([tieBreakPass]);
    }
    for (const candidate of tiedColumns) {
      voteMap.get(candidate.name)!.push(toColumnVote(findColumnEntry(tieBreakPass, candidate.name)));
    }
  }

  const results = new Map<string, ColumnVote>();
  for (const candidate of batch) {
    results.set(candidate.name, reconcileColumnVotes(voteMap.get(candidate.name)!, rules));
  }

  return { tablePurpose, results };
};

type EnrichTableResult = {
  columnsResolved: number;
  columnsAmbiguous: number;
  questionsCreated: number;
  /** The purpose written in this run, for the context of objects described after this one. */
  purpose?: string;
};

/** Meanings settled so far in this run, shared across tables as context (only those confident enough). */
type KnownMeanings = {
  byObjectColumn: Map<string, string>;
  byColumnName: Map<string, string>;
};

/** Bases of the model's own answers: a full run describes these again. */
const LLM_BASES = new Set<DbEnrichmentConfidenceBasis>(['fk_lookup_sampled', 'value_sampled', 'name_pattern_only', 'definition_read']);

type DescribeContext = {
  dataSourcesService: DataSourcesService;
  dialectLabel: string;
  dataSourceId: string;
  runId: number;
  /** The run's models, cheapest first (#112 Phase 2 routing); one route without routing. */
  ladder: DraftTaskRoute[];
  settings: DbEnrichmentSettings;
  mode: 'incremental' | 'full';
  sampleDataAllowed: boolean;
  privacyLocal: boolean;
  known: KnownMeanings;
  emit: EnrichmentEmit;
};

/** Whether a row should be (re)described in this run: new rows always; in a full run also the engine's own earlier answers. */
export const needsDescription = (item: DbEnrichmentItem, mode: 'incremental' | 'full'): boolean => {
  if (item.status === 'pending') return true;
  if (mode !== 'full') return false;
  return item.status === 'needs-review' || (item.status === 'inferred' && item.confidenceBasis !== null && LLM_BASES.has(item.confidenceBasis));
};

const enrichTable = async (
  ctx: DescribeContext,
  object: HarvestedObject,
): Promise<EnrichTableResult> => {
  const { settings, dataSourceId } = ctx;
  const objectType = object.objectType as 'TABLE' | 'VIEW';
  const confidenceByBasis = settings.confidenceByBasis;
  const rules: VoteRules = { threshold: settings.describe.meaningAgreementThreshold, passes: settings.describe.selfConsistencyPasses };
  const model = buildEnrichmentModel(ctx.ladder, buildSystemPrompt(settings.knowledgeLanguage), settings, ctx.emit);
  const items = await itemRepository.listItemsForObject(dataSourceId, object.objectType, object.objectName);
  const objectItem = items.find((item) => item.itemKind === 'OBJECT');
  const columnItems = items.filter((item) => item.itemKind === 'COLUMN');
  const groundTruth = resolveGroundTruth(dataSourceId, objectType, object.objectName);
  const outgoingEdgeByColumn = new Map(object.relations.map((edge) => [edge.fromColumn, edge]));
  const itemTarget = { dataSourceId, objectType: object.objectType, objectName: object.objectName, runId: ctx.runId };

  // Notes people wrote in the Data Studio semantic layer are human-authored knowledge.
  for (const item of columnItems) {
    const note = groundTruth.columnNotes.get(item.itemName);
    if (note && item.status !== 'human' && item.status !== 'verified') {
      await itemRepository.updateItemMeaning({
        ...itemTarget, itemKind: 'COLUMN', itemName: item.itemName,
        description: note, confidence: confidenceByBasis.human_authored, confidenceBasis: 'human_authored', status: 'human',
        evidence: [{ basis: 'human_authored', note: 'Data Studio semantic layer' }],
      });
      item.status = 'human';
      item.description = note;
    }
  }
  if (groundTruth.tablePurpose && objectItem && objectItem.status !== 'human' && objectItem.status !== 'verified') {
    await itemRepository.updateItemMeaning({
      ...itemTarget, itemKind: 'OBJECT', itemName: '',
      description: groundTruth.tablePurpose, confidence: confidenceByBasis.human_authored, confidenceBasis: 'human_authored', status: 'human',
      evidence: [{ basis: 'human_authored', note: 'Data Studio semantic layer' }],
    });
    objectItem.status = 'human';
  }

  const wantsPurpose = Boolean(objectItem && needsDescription(objectItem, ctx.mode));
  const candidates: CandidateColumn[] = columnItems
    .filter((item) => needsDescription(item, ctx.mode))
    .map((item) => {
      const details = item.details as DbEnrichmentColumnDetails;
      const edge = outgoingEdgeByColumn.get(item.itemName);
      const hint = typeof item.details.reviewHint === 'string' ? item.details.reviewHint.trim() : '';
      return {
        name: item.itemName,
        dataType: details.dataType ?? '',
        profile: details.profile ?? undefined,
        ...(edge ? { fkTargetTable: edge.toTable } : {}),
        ...(hint ? { hint } : {}),
      };
    });

  if (candidates.length === 0 && !wantsPurpose) {
    return { columnsResolved: 0, columnsAmbiguous: 0, questionsCreated: 0 };
  }

  // Samples go to the model only while the settings and the AI privacy rules allow it, and never
  // values of personal columns (profile, semantic layer marks or personal-looking names).
  const personalContext = ctx.privacyLocal ? null : personalMaskContextFor(listEdgeModels, { dataSourceId, objectName: object.objectName });
  const maxValues = settings.profiling.maxDistinctValues;
  const sampled = await mapWithConcurrency(candidates, settings.describe.llmConcurrency, async (candidate): Promise<CandidateColumn> => {
    if (!ctx.sampleDataAllowed || candidate.profile?.personal || SENSITIVE_COLUMN_PATTERN.test(candidate.name)) {
      return candidate;
    }
    if (personalContext && isPersonalColumn(candidate.name, personalContext)) {
      return candidate;
    }
    if (candidate.fkTargetTable) {
      try {
        const targetFields = (await ctx.dataSourcesService.listObjectFields(dataSourceId, 'TABLE', candidate.fkTargetTable)).body.items;
        if (targetFields.length === 0 || targetFields.some((field) => SENSITIVE_COLUMN_PATTERN.test(field.name))) {
          return candidate;
        }
        const edge = outgoingEdgeByColumn.get(candidate.name) as SchemaRelationEdge;
        const sql = buildScopedReferenceRowsSql(ctx.dialectLabel, edge, maxValues + 1);
        if (!sql) return candidate;
        const rows = (await ctx.dataSourcesService.executeDataSourceQuery({ dataSourceId, sql })).body.data;
        if (Array.isArray(rows) && rows.length > 0 && rows.length <= maxValues) {
          const targetContext = ctx.privacyLocal
            ? null
            : personalMaskContextFor(listEdgeModels, { dataSourceId, objectName: candidate.fkTargetTable });
          return { ...candidate, fkGlossarySample: targetContext ? maskPersonalValues(rows, targetContext) : rows };
        }
      } catch {
        // no sample
      }
      return candidate;
    }
    const top = candidate.profile?.topValues;
    if (top && top.length > 0) {
      return {
        ...candidate,
        distinctValueSample: top.map((entry) => ({ value: entry.value, frequency: entry.count })),
        distinctValueSampleTruncated: candidate.profile?.topValuesComplete === false,
      };
    }
    return candidate;
  });

  let questionsCreated = 0;
  let columnsResolved = 0;
  let columnsAmbiguous = 0;
  let tablePurpose: string | undefined;

  const knownForTable = (): string => columnItems
    .filter((item) => item.description && item.status !== 'pending' && item.status !== 'needs-review')
    .map((item) => `${item.itemName}: ${item.description}`)
    .join('; ');

  const relationsLine = object.relations.length > 0
    ? object.relations.map((edge) => {
      const targetMeaning = ctx.known.byObjectColumn.get(`${edge.toTable}.${edge.toColumn}`);
      const base = `${edge.fromColumn} -> ${edge.toTable}.${edge.toColumn}`;
      return targetMeaning ? `${base} (${targetMeaning})` : base;
    }).join('; ')
    : '(none)';
  const allColumnsLine = object.columns.map((field) => `${field.name}${field.isPrimaryKey ? ' PK' : ''}:${field.dataType}`).join(', ');

  const writeColumn = async (candidate: CandidateColumn, vote: ColumnVote | undefined): Promise<void> => {
    const hadSample = Boolean(candidate.fkGlossarySample ?? candidate.distinctValueSample);
    if (!vote || vote.ambiguous) {
      // #112 Phase 3 — a person is asked only about objects important enough; the rest stay marked for review.
      const importance = objectItem?.importance ?? null;
      const worthAsking = importance === null || importance >= settings.review.questionMinImportance;
      if (worthAsking) {
        const question = await dbEnrichmentRepository.createQuestion({
          dataSourceId,
          runId: ctx.runId,
          objectType: object.objectType,
          objectName: object.objectName,
          columnName: candidate.name,
          kind: hadSample ? 'value_glossary' : 'column_meaning',
          question: `What does the "${candidate.name}" column on "${object.objectName}" represent?`,
          reason: [vote?.ambiguityReason ?? 'The assistant could not confidently determine this column\'s meaning.'],
          candidates: vote?.valueGlossary?.map((entry) => entry.meaning).filter(Boolean),
        });
        if (question.created) questionsCreated += 1;
      }
      const note = worthAsking ? vote?.ambiguityReason : ['Low importance: no question was asked', vote?.ambiguityReason].filter(Boolean).join('. ');
      await itemRepository.updateItemMeaning({
        ...itemTarget, itemKind: 'COLUMN', itemName: candidate.name,
        description: vote?.meaning || null, confidence: confidenceByBasis.unresolved, confidenceBasis: 'unresolved', status: 'needs-review',
        evidence: [{ basis: 'unresolved', ...(note ? { note } : {}) }],
        ...(vote?.valueGlossary ? { detailsPatch: { valueGlossary: vote.valueGlossary } } : {}),
      });
      columnsAmbiguous += 1;
      return;
    }
    const basis: DbEnrichmentConfidenceBasis = candidate.fkGlossarySample
      ? 'fk_lookup_sampled'
      : hadSample ? 'value_sampled' : 'name_pattern_only';
    const confidence = vote.resolvedViaTieBreak
      ? confidenceByBasis[basis] * settings.describe.tieBreakConfidenceDiscount
      : confidenceByBasis[basis];
    await itemRepository.updateItemMeaning({
      ...itemTarget, itemKind: 'COLUMN', itemName: candidate.name,
      description: vote.meaning, confidence, confidenceBasis: basis, status: 'inferred',
      evidence: [{ basis, ...(vote.resolvedViaTieBreak ? { note: 'resolved by a tie-break pass' } : {}) }],
      detailsPatch: { ...(vote.valueGlossary ? { valueGlossary: vote.valueGlossary } : {}), ...(hadSample ? { sampledAt: new Date().toISOString() } : {}) },
    });
    const columnItem = columnItems.find((item) => item.itemName === candidate.name);
    if (columnItem?.status === 'needs-review') {
      // The engine settled what it once asked about: the question is closed.
      await dbEnrichmentRepository.dismissOpenQuestionsFor({ dataSourceId, objectType: object.objectType, objectName: object.objectName, columnName: candidate.name });
    }
    if (columnItem) {
      columnItem.description = vote.meaning;
      columnItem.status = 'inferred';
    }
    if (confidence >= settings.describe.crossTableContextMinConfidence) {
      ctx.known.byObjectColumn.set(`${object.objectName}.${candidate.name}`, vote.meaning);
      if (!ctx.known.byColumnName.has(candidate.name)) ctx.known.byColumnName.set(candidate.name, vote.meaning);
    }
    columnsResolved += 1;
  };

  // Shrinks (never grows back) whenever a batch fails outright and has to split.
  let currentBatchSize = settings.describe.columnBatchSize;

  const processBatch = async (batch: CandidateColumn[]): Promise<void> => {
    const candidateLines = batch.map((candidate) => (
      `- ${candidate.name} (${candidate.dataType})${formatProfile(candidate.profile)}: ${formatCandidateSample(candidate)}`
      + (candidate.hint ? ` - a reviewer's hint about this column: ${JSON.stringify(candidate.hint)}` : '')
    )).join('\n');
    const crossTableContext = batch
      .map((candidate) => ctx.known.byColumnName.get(candidate.name) ? `${candidate.name}: ${ctx.known.byColumnName.get(candidate.name)}` : '')
      .filter(Boolean)
      .join('; ');
    const userContent = [
      `Dialect: ${ctx.dialectLabel}`,
      `Table: ${object.objectName} (${object.objectType})`,
      `All columns: ${allColumnsLine}`,
      `Outgoing relationships from this table: ${relationsLine}`,
      `Already-known meanings of other columns in this table, for context only - do not repeat these in your answer: ${knownForTable() || '(none yet)'}`,
      `Meanings already resolved for same-named columns elsewhere in this data source, for reference only - this table's own context takes precedence: ${crossTableContext || '(none)'}`,
      'Columns needing your help (with any sample data available):',
      candidateLines,
    ].join('\n');
    try {
      const { tablePurpose: batchTablePurpose, results } = await resolveColumnBatch(model, rules, userContent, batch);
      if (batchTablePurpose && !tablePurpose) {
        tablePurpose = batchTablePurpose;
      }
      for (const candidate of batch) {
        await writeColumn(candidate, results.get(candidate.name));
      }
    } catch {
      // The whole call failed (network, timeout, context overflow). A smaller batch may still fit.
      if (batch.length > 1) {
        await ctx.emit(`"${object.objectName}": a batch of ${batch.length} column(s) failed outright, splitting and retrying.`);
        const mid = Math.ceil(batch.length / 2);
        currentBatchSize = Math.min(currentBatchSize, mid);
        await processBatch(batch.slice(0, mid));
        await processBatch(batch.slice(mid));
      }
    }
  };

  const multiBatch = sampled.length > settings.describe.columnBatchSize;
  let cursor = 0;
  while (cursor < sampled.length) {
    const batch = sampled.slice(cursor, cursor + currentBatchSize);
    cursor += batch.length;
    if (multiBatch) {
      await ctx.emit(`"${object.objectName}": resolving columns batch (${batch.length} column(s), ${cursor}/${sampled.length} queued so far).`);
    }
    await processBatch(batch);
  }

  if (wantsPurpose && !tablePurpose && object.columns.length > 0) {
    // Every column is already known: one call for the table's purpose alone.
    try {
      const first = object.columns[0];
      const pass = await callEnrichmentModel(model, [
        `Dialect: ${ctx.dialectLabel}`,
        `Table: ${object.objectName} (${object.objectType})`,
        `All columns: ${allColumnsLine}`,
        `Outgoing relationships from this table: ${relationsLine}`,
        `Already-known meanings of other columns in this table: ${knownForTable() || '(none)'}`,
        'Columns needing your help (with any sample data available):',
        `- ${first.name} (${first.dataType}): (no sample available)`,
      ].join('\n'));
      tablePurpose = extractTablePurpose([pass]);
    } catch {
      // purpose stays pending
    }
  }

  if (wantsPurpose && tablePurpose) {
    const described = columnItems.filter((item) => itemRepository.isDescribedStatus(item.status)).length;
    const share = columnItems.length > 0 ? described / columnItems.length : 1;
    const low = confidenceByBasis.name_pattern_only;
    const high = confidenceByBasis.value_sampled;
    await itemRepository.updateItemMeaning({
      ...itemTarget, itemKind: 'OBJECT', itemName: '',
      description: tablePurpose,
      confidence: Number((low + (high - low) * share).toFixed(4)),
      confidenceBasis: 'name_pattern_only', status: 'inferred',
      evidence: [{ basis: 'name_pattern_only', note: `${described}/${columnItems.length} column(s) known` }],
    });
  }

  return { columnsResolved, columnsAmbiguous, questionsCreated, ...(wantsPurpose && tablePurpose ? { purpose: tablePurpose } : {}) };
};

const enabledChatModelIds = (settings: AiSettings): string[] => settings.models
  .filter((model) => model.enabled && model.capabilities?.chat)
  .map((model) => model.id);

/**
 * Hard precondition: a chat-capable AI model must be configured, enabled, and allowed by the data
 * source's DB Enrichment settings (an empty allow list allows every enabled chat model).
 */
export const assertAiAvailableForEnrichment = (requestedModelId?: string, allowedModelIds: string[] = []): string => {
  const settings = aiManager.getSettings();
  if (!settings?.enabled) {
    throw new HttpError(503, 'AI is disabled in platform settings. Configure and enable a chat model before running the DB Enricher.');
  }
  const requested = requestedModelId?.trim();
  const allowed = allowedModelIds.length > 0 ? new Set(allowedModelIds) : null;
  if (requested && allowed && !allowed.has(requested)) {
    throw new HttpError(400, 'The selected model is not allowed for DB Enrichment on this data source.');
  }
  const modelId = resolveFieldAssistChatModelId(settings, requested);
  if (!modelId) {
    throw new HttpError(
      requested ? 400 : 503,
      requested
        ? 'The selected model is not available for chat.'
        : 'No chat-capable AI model is configured. Configure one before running the DB Enricher.',
    );
  }
  if (!allowed || allowed.has(modelId)) {
    return modelId;
  }
  const fallback = enabledChatModelIds(settings).find((id) => allowed.has(id));
  if (!fallback) {
    throw new HttpError(503, 'None of the models allowed for DB Enrichment on this data source is enabled for chat.');
  }
  return fallback;
};

export const isAiAvailableForEnrichment = (): boolean => {
  try {
    assertAiAvailableForEnrichment();
    return true;
  } catch {
    return false;
  }
};

export type DbEnrichmentRunDeps = {
  dataSourcesService: DataSourcesService;
  edgeDbQuery: EdgeDbQueryFn;
  /** Whether the run's job was cancelled; asked between stages and between objects. */
  isCancelRequested?: () => Promise<boolean>;
};

/** Thrown at the next check after the run's job was cancelled; `runEnrichment` turns it into a cancelled run. */
export class DbEnrichmentRunCancelledError extends Error {
  constructor() {
    super('The DB enrichment run was cancelled.');
    this.name = 'DbEnrichmentRunCancelledError';
  }
}

export type DbEnrichmentRunOutcome = 'finished' | 'cancelled';

/** #112 Phase 2 — model use per run, from the AI usage ledger (every call of a run carries its key). */
export const readDbEnrichmentRunUsage = async (runKeys: string[]): Promise<Map<string, DbEnrichmentModelUsage[]>> => {
  const byRun = new Map<string, DbEnrichmentModelUsage[]>();
  const aiSettings = aiManager.getSettings();
  for (const row of await groupAiUsageByRunAndModel(runKeys)) {
    const list = byRun.get(row.runKey) ?? [];
    list.push({
      modelId: row.modelId,
      calls: row.calls,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      // A model with no price records no cost: say so instead of showing zero.
      cost: row.costMicros === 0 && !modelPrice(aiSettings, row.modelId).priced ? null : microsToAmount(row.costMicros),
      currency: row.currency,
    });
    byRun.set(row.runKey, list);
  }
  for (const list of byRun.values()) list.sort((left, right) => right.calls - left.calls);
  return byRun;
};

/** Which limit a run has reached, if any. Tokens and cost come from the ledger, which is written right after each call. */
export const reachedRunLimit = (
  limits: DbEnrichmentRunLimits | null | undefined,
  elapsedMs: number,
  usage: DbEnrichmentModelUsage[],
): DbEnrichmentPauseReason | null => {
  if (!limits) return null;
  if (limits.maxMinutes !== null && elapsedMs >= limits.maxMinutes * 60_000) return 'time';
  const tokens = usage.reduce((sum, row) => sum + row.inputTokens + row.outputTokens, 0);
  if (limits.maxTokens !== null && tokens >= limits.maxTokens) return 'tokens';
  const cost = usage.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  if (limits.maxCost !== null && cost >= limits.maxCost) return 'cost';
  return null;
};

const PAUSE_REASON_TEXT: Record<DbEnrichmentPauseReason, string> = {
  tokens: 'token',
  cost: 'cost',
  time: 'time',
};

/**
 * #112 — one run: Harvest (every object, structure, definitions, dependencies) → Profile (column
 * statistics) → human answers applied again → Relate (inferred relations, checked by read-only
 * probes) → Describe bottom-up (tables from columns and samples; views, procedures, functions and
 * triggers from their definitions, with a grounding check) → metrics.
 */
/**
 * The run's model routes: with several models each step of the ladder is pinned to its model; one
 * model may be routed to a local model for labels unless an allow list pins the models.
 */
const buildRunLadder = (settings: DbEnrichmentSettings, modelId: string, ladderIds: string[]): DraftTaskRoute[] => {
  const aiSettings = aiManager.getSettings();
  const pinned = settings.allowedModelIds.length > 0;
  return ladderIds.length > 1
    ? ladderIds.map((id) => routeDraftTask('db-enrichment-labels', id, id))
    : [routeDraftTask('db-enrichment-labels', modelId, pinned || modelId !== aiSettings?.defaultModelId ? modelId : undefined)];
};

/** #112 Phase 4 — group into domains and gather the glossary; a failure is logged, the run goes on. */
const organizeStage = async (input: {
  envelope: DbEnrichmentJobEnvelope;
  settings: DbEnrichmentSettings;
  ladder: DraftTaskRoute[];
  forceModel: boolean;
  emit: EnrichmentEmit;
}): Promise<void> => {
  await dbEnrichmentRepository.setRunStage(input.envelope.runId, 'organize');
  try {
    await organizeDataSource({
      dataSourceId: input.envelope.dataSourceId,
      runId: input.envelope.runId,
      settings: input.settings,
      ladder: input.ladder,
      forceModel: input.forceModel,
      emit: input.emit,
    });
  } catch (error) {
    await input.emit(`Grouping into domains failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * #112 Phase 6c — questions for the most run SELECT shapes of the query log, as verified-query
 * suggestions; a failure is logged, the run goes on.
 */
const suggestStage = async (input: {
  envelope: DbEnrichmentJobEnvelope;
  settings: DbEnrichmentSettings;
  ladder: DraftTaskRoute[];
  emit: EnrichmentEmit;
}): Promise<void> => {
  const { queryLog } = input.settings;
  if (!queryLog.enabled || queryLog.suggestQuestions <= 0 || input.ladder.length === 0) return;
  await dbEnrichmentRepository.setRunStage(input.envelope.runId, 'suggest');
  try {
    const result = await suggestVerifiedQueries({
      dataSourceId: input.envelope.dataSourceId,
      runId: input.envelope.runId,
      settings: input.settings,
      ladder: input.ladder,
      emit: input.emit,
      listVerifiedSql: () => listVerifiedQueries({ answerKinds: ['sql'] }),
    });
    if (result.considered > 0) {
      await input.emit(`Suggested ${result.suggested} verified quer${result.suggested === 1 ? 'y' : 'ies'} from the query log${result.failed ? ` (${result.failed} without a question)` : ''}.`);
    }
  } catch (error) {
    if (isAiBudgetExceededError(error)) {
      await input.emit('Suggesting verified queries stopped: the AI budget is spent.');
      return;
    }
    await input.emit(`Suggesting verified queries failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * #112 Phase 5 — bring the knowledge index up to date (only new or changed texts are embedded). A
 * failure is recorded on the run's sources and logged; the run still completes.
 */
const indexStage = async (input: {
  envelope: DbEnrichmentJobEnvelope;
  settings: DbEnrichmentSettings;
  dataSourcesService: DbEnrichmentRunDeps['dataSourcesService'];
  resources: DbEnrichmentResourceTracker;
  emit: EnrichmentEmit;
}): Promise<void> => {
  if (!input.settings.index.enabled) {
    input.resources.skipped('embeddings', 'disabled_in_settings');
    return;
  }
  await dbEnrichmentRepository.setRunStage(input.envelope.runId, 'index');
  try {
    const documentation = await buildDbEnrichmentDocumentation(input.dataSourcesService, input.envelope.dataSourceId);
    const result = await indexDataSource({ documentation, settings: input.settings, emit: input.emit });
    input.resources.used('embeddings', result.documents);
    await input.emit(`Search index: ${result.documents} text(s), ${result.embedded} embedded, ${result.removed} removed.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    input.resources.set('embeddings', 'failed', { reason: 'query_failed', detail: message });
    await input.emit(`Building the search index failed: ${message}`);
  }
};

export const runEnrichment = (
  envelope: DbEnrichmentJobEnvelope,
  deps: DbEnrichmentRunDeps,
  onProgress?: (processed: number, total: number, message: string) => Promise<void>,
): Promise<DbEnrichmentRunOutcome> => runWithAiUsageContext(
  // Every model call of the run carries the run's key: per-model usage, and the limits, read it back.
  { runKey: dbEnrichmentRepository.dbEnrichmentRunKey(envelope.runId), kind: 'enrichment' },
  async () => {
    try {
      await runEnrichmentMetered(envelope, deps, onProgress);
      return 'finished';
    } catch (error) {
      if (!(error instanceof DbEnrichmentRunCancelledError)) throw error;
      await dbEnrichmentRepository.cancelRun(envelope.runId);
      await dbEnrichmentRepository.appendRunLog(envelope.runId, 'Cancelled: the run stopped where it was; what it wrote before stays.');
      return 'cancelled';
    }
  },
);

const runEnrichmentMetered = async (
  envelope: DbEnrichmentJobEnvelope,
  deps: DbEnrichmentRunDeps,
  onProgress?: (processed: number, total: number, message: string) => Promise<void>,
): Promise<void> => {
  const { dataSourcesService, edgeDbQuery } = deps;
  const runStartedAt = Date.now();
  // A cancelled job stops the run at the next stage or object.
  const stopIfCancelled = async (): Promise<void> => {
    if (deps.isCancelRequested && await deps.isCancelRequested()) throw new DbEnrichmentRunCancelledError();
  };
  const source = dataSourcesService.list({}).body.items.find((item) => item.id === envelope.dataSourceId);
  if (!source) {
    throw new HttpError(404, 'Data source not found.');
  }
  const settings = await dbEnrichmentRepository.getSettings(envelope.dataSourceId);
  const resources = new DbEnrichmentResourceTracker();
  const mode = envelope.mode ?? 'incremental';

  let modelId: string | null = null;
  try {
    modelId = assertAiAvailableForEnrichment(envelope.modelId, settings.allowedModelIds);
  } catch (error) {
    resources.skipped('llm', 'no_model', error instanceof Error ? error.message : undefined);
  }
  // #112 Phase 2 — the models the run climbs, cheapest first; the run is recorded under the first.
  const ladderIds = modelId
    ? buildModelLadder({ aiSettings: aiManager.getSettings(), settings, modelId, requested: Boolean(envelope.modelRequested) })
    : [];
  if (ladderIds.length > 1) modelId = ladderIds[0];

  await dbEnrichmentRepository.startRun(envelope.runId, modelId ?? undefined);

  let processed = 0;
  let total = 0;
  const emit: EnrichmentEmit = async (message) => {
    await dbEnrichmentRepository.appendRunLog(envelope.runId, message);
    if (onProgress) {
      await onProgress(Math.min(processed, total), total, message);
    }
  };
  const saveResources = () => dbEnrichmentRepository.setRunResourceStatus(envelope.runId, resources.list());

  // #112 Phase 4 — an organize run only groups into domains and gathers the glossary again.
  if (envelope.scope === 'ORGANIZE') {
    const ladder = modelId ? buildRunLadder(settings, modelId, ladderIds) : [];
    if (modelId) resources.used('llm');
    else await emit('No allowed AI model is available: domains are grouped without names from a model and no glossary is gathered.');
    await saveResources();
    await stopIfCancelled();
    await organizeStage({ envelope, settings, ladder, forceModel: true, emit });
    await stopIfCancelled();
    await indexStage({ envelope, settings, dataSourcesService, resources, emit });
    await saveResources();
    const metrics = await computeDbEnrichmentMetrics(envelope.dataSourceId, settings);
    await dbEnrichmentRepository.completeRun(envelope.runId, metrics.confidence);
    await emit('Completed.');
    return;
  }

  // #112 Phase 5 — an index run only brings the search index up to date.
  if (envelope.scope === 'INDEX') {
    await stopIfCancelled();
    await indexStage({ envelope, settings, dataSourcesService, resources, emit });
    await saveResources();
    const metrics = await computeDbEnrichmentMetrics(envelope.dataSourceId, settings);
    await dbEnrichmentRepository.completeRun(envelope.runId, metrics.confidence);
    await emit('Completed.');
    return;
  }

  // #112 Phase 4 — a translate run only translates the documentation's texts for the exports.
  if (envelope.scope === 'TRANSLATE') {
    await stopIfCancelled();
    await dbEnrichmentRepository.setRunStage(envelope.runId, 'translate');
    if (!envelope.language) {
      await emit('No language to translate into: nothing was translated.');
    } else if (!modelId) {
      await emit('No allowed AI model is available: nothing was translated.');
    } else {
      resources.used('llm');
      await saveResources();
      const documentation = await buildDbEnrichmentDocumentation(dataSourcesService, envelope.dataSourceId);
      await translateDocumentation({
        documentation,
        language: envelope.language,
        settings,
        ladder: buildRunLadder(settings, modelId, ladderIds),
        emit,
        onProgress: async (done, count) => {
          await stopIfCancelled();
          processed = done;
          total = count;
          await dbEnrichmentRepository.updateRunProgress(envelope.runId, { tablesProcessed: done, tablesTotal: count });
        },
      });
    }
    await saveResources();
    const metrics = await computeDbEnrichmentMetrics(envelope.dataSourceId, settings);
    await dbEnrichmentRepository.completeRun(envelope.runId, metrics.confidence);
    await emit('Completed.');
    return;
  }

  // 1. Harvest
  await stopIfCancelled();
  await dbEnrichmentRepository.setRunStage(envelope.runId, 'harvest');
  const harvested = await harvestDataSource({
    dataSourcesService,
    edgeDbQuery,
    dataSourceId: envelope.dataSourceId,
    sourceType: source.type,
    database: source.database,
    settings,
    runId: envelope.runId,
    resources,
    emit,
  });
  await saveResources();

  // 2. Profile — a scoped run measures only the objects it names (describing one object again stays quick).
  const scopeSet = envelope.scope === 'TABLES' && envelope.tables ? new Set(envelope.tables) : null;
  await stopIfCancelled();
  await dbEnrichmentRepository.setRunStage(envelope.runId, 'profile');
  await profileDataSource({
    edgeDbQuery,
    dataSourceId: envelope.dataSourceId,
    sourceType: source.type,
    database: source.database,
    objects: scopeSet ? harvested.filter((object) => scopeSet.has(object.objectName)) : harvested,
    mode,
    settings,
    resources,
    isPersonalName: (objectName, columnName) => isPersonalColumn(
      columnName,
      personalMaskContextFor(listEdgeModels, { dataSourceId: envelope.dataSourceId, objectName }),
    ),
    emit,
  });
  await saveResources();

  // 3. Human answers hold whatever the harvest rebuilt.
  const reapplied = await dbEnrichmentRepository.reapplyAnsweredQuestions(envelope.dataSourceId);
  if (reapplied > 0) await emit(`Applied ${reapplied} answered question(s) again.`);

  // 4. Relate: relations the database does not declare (no model needed).
  await stopIfCancelled();
  await dbEnrichmentRepository.setRunStage(envelope.runId, 'relate');
  const probes = new DbEnrichmentProbeRunner(edgeDbQuery, { dataSourceId: envelope.dataSourceId, database: source.database }, settings.probes);
  const related = await relateDataSource({
    dataSourceId: envelope.dataSourceId,
    sourceType: source.type,
    objects: harvested,
    mode,
    settings,
    runId: envelope.runId,
    probes,
    emit,
  });

  // 5. Describe bottom-up: what an object rests on is described before it.
  await stopIfCancelled();
  await dbEnrichmentRepository.setRunStage(envelope.runId, 'describe');
  const describable = new Set(['TABLE', 'VIEW', ...(settings.describe.describeRoutines ? ['PROCEDURE', 'FUNCTION', 'TRIGGER'] : [])]);
  const toDescribe = orderForDescribe(
    harvested
      .filter((object) => describable.has(object.objectType) && !object.outOfScope)
      .filter((object) => !scopeSet || scopeSet.has(object.objectName)),
    related.byTable,
  ).map((object) => {
    // Inferred relations join the declared ones as context and for lookup samples.
    const inferred = object.objectType === 'TABLE' ? related.byTable.get(object.objectName.toLowerCase()) ?? [] : [];
    return inferred.length > 0 ? { ...object, relations: [...object.relations, ...inferred] } : object;
  });
  // #112 Phase 2 — a resumed run skips what the paused runs before it had finished.
  const doneBefore = await dbEnrichmentRepository.listDoneObjects(envelope.resumeOfRunIds ?? []);
  if (doneBefore.size > 0) {
    const before = toDescribe.length;
    toDescribe.splice(0, toDescribe.length, ...toDescribe.filter((object) => (
      !doneBefore.has(dbEnrichmentRepository.runObjectKey(object.objectType, object.objectName))
    )));
    await emit(`Resuming: ${before - toDescribe.length} object(s) were finished by the paused run, ${toDescribe.length} left.`);
  }
  total = toDescribe.length;
  await dbEnrichmentRepository.updateRunProgress(envelope.runId, { tablesTotal: total });
  const doneObjects = [...doneBefore];
  let pauseReason: DbEnrichmentPauseReason | null = null;

  let columnsResolvedTotal = 0;
  let columnsAmbiguousTotal = 0;
  let questionsCreatedTotal = 0;
  // #31 A5 — hybrid routing: labels may go to a local model, unless an allow list pins the models.
  // #112 Phase 2 — with several models each step of the ladder is pinned to its model.
  const ladder = modelId ? buildRunLadder(settings, modelId, ladderIds) : [];

  if (modelId) {
    const aiSettings = aiManager.getSettings();
    const route = ladder[0];
    // Row values go out only when every model the run may reach allows them.
    const privacies = ladder.map((step) => resolveModelPrivacyPolicy(aiSettings, step.privacyModelId));
    const privacy = { sampleDataAllowed: privacies.every((entry) => entry.sampleDataAllowed), local: privacies.every((entry) => entry.local) };
    const sampleDataAllowed = settings.sendRowDataToModels && privacy.sampleDataAllowed;
    if (!settings.sendRowDataToModels) resources.skipped('sampleData', 'disabled_in_settings');
    else if (!privacy.sampleDataAllowed) resources.skipped('sampleData', 'disabled_in_ai_settings');
    else resources.used('sampleData');
    if (ladder.length > 1) await emit(`Models, cheapest first: ${ladderIds.join(' → ')}; an answer that fails a check goes to the next one.`);
    else await emit(route.routedToLocal
      ? `Using local model ${route.modelId} (model ${modelId} if it fails).`
      : `Using model ${modelId}.`);

    const known: KnownMeanings = { byObjectColumn: new Map(), byColumnName: new Map() };
    for (const item of await itemRepository.listItemsForDataSource(envelope.dataSourceId, { kinds: ['COLUMN'] })) {
      if (!item.description || (item.confidence ?? 0) < settings.describe.crossTableContextMinConfidence) continue;
      known.byObjectColumn.set(`${item.objectName}.${item.itemName}`, item.description);
      if (!known.byColumnName.has(item.itemName)) known.byColumnName.set(item.itemName, item.description);
    }

    const objectsByName = new Map<string, HarvestedObject>();
    for (const object of harvested) {
      const key = object.objectName.toLowerCase();
      if (!objectsByName.has(key) || object.objectType === 'TABLE') objectsByName.set(key, object);
    }
    const purposeByName = new Map<string, string>();
    for (const item of await itemRepository.listItemsForDataSource(envelope.dataSourceId, { kinds: ['OBJECT'] })) {
      if (item.description && itemRepository.isDescribedStatus(item.status)) purposeByName.set(item.objectName.toLowerCase(), item.description);
    }
    const definitionCtx = {
      dataSourceId: envelope.dataSourceId,
      runId: envelope.runId,
      sourceType: source.type,
      ladder,
      settings,
      mode,
      objectsByName,
      purposeByName,
      probes,
      needsDescription: (item: itemRepository.DbEnrichmentItem) => needsDescription(item, mode),
      emit,
    };

    const ctx: DescribeContext = {
      dataSourcesService,
      dialectLabel: source.type,
      dataSourceId: envelope.dataSourceId,
      runId: envelope.runId,
      ladder,
      settings,
      mode,
      sampleDataAllowed,
      privacyLocal: privacy.local,
      known,
      emit,
    };
    let llmFailures = 0;
    const runKey = dbEnrichmentRepository.dbEnrichmentRunKey(envelope.runId);
    for (const object of toDescribe) {
      await stopIfCancelled();
      // #112 Phase 2 — a reached limit pauses the run before the next object.
      if (envelope.limits) {
        const usage = (await readDbEnrichmentRunUsage([runKey]).catch(() => new Map<string, DbEnrichmentModelUsage[]>())).get(runKey) ?? [];
        pauseReason = reachedRunLimit(envelope.limits, Date.now() - runStartedAt, usage);
        if (pauseReason) break;
      }
      let objectFailed = false;
      try {
        // A table, or a view whose definition the login may not read, is described from its columns.
        if (object.objectType === 'TABLE' || (object.objectType === 'VIEW' && !object.definition)) {
          const result = await enrichTable(ctx, object);
          columnsResolvedTotal += result.columnsResolved;
          columnsAmbiguousTotal += result.columnsAmbiguous;
          questionsCreatedTotal += result.questionsCreated;
          if (result.purpose) purposeByName.set(object.objectName.toLowerCase(), result.purpose);
        } else {
          const result = await describeFromDefinition(definitionCtx, object);
          if (result.grounded) columnsResolvedTotal += result.columnsWritten ?? 0;
          else columnsAmbiguousTotal += result.columnsWritten ?? 0;
          if (result.summary) purposeByName.set(object.objectName.toLowerCase(), result.summary);
        }
      } catch (error) {
        // A spent AI budget stops the describe stage: every call after it would fail the same way.
        if (isAiBudgetExceededError(error)) {
          await emit('The AI budget for this period is spent; describing stopped.');
          llmFailures += toDescribe.length - processed;
          break;
        }
        llmFailures += 1;
        objectFailed = true;
        const message = error instanceof Error ? error.message : 'Unknown error';
        await emit(`Enrichment failed for "${object.objectName}": ${message}`);
      }
      processed += 1;
      // A failed object is not finished: a resume tries it again.
      if (!objectFailed) doneObjects.push(dbEnrichmentRepository.runObjectKey(object.objectType, object.objectName));
      await dbEnrichmentRepository.updateRunProgress(envelope.runId, {
        tablesProcessed: processed,
        columnsResolved: columnsResolvedTotal,
        columnsAmbiguous: columnsAmbiguousTotal,
        questionsCreated: questionsCreatedTotal,
      });
      if (processed % 10 === 0 || processed === total) {
        await emit(`Described ${processed}/${total} object(s).`);
      }
    }
    const attempted = pauseReason ? processed : toDescribe.length;
    if (attempted > 0 && llmFailures >= attempted) resources.set('llm', 'failed', { reason: 'query_failed' });
    else if (llmFailures > 0) resources.set('llm', 'partial', { reason: 'query_failed', count: attempted - llmFailures });
    else resources.used('llm', attempted);
  } else {
    resources.skipped('sampleData', 'no_model');
    await emit('No allowed AI model is available: harvest and profile ran, descriptions were skipped.');
  }
  probes.report(resources);
  await saveResources();

  // 6. Organize: domains and the glossary, for a run over the whole database that was not paused.
  if (!scopeSet && !pauseReason && settings.domains.enabled) {
    await stopIfCancelled();
    await organizeStage({ envelope, settings, ladder, forceModel: mode === 'full', emit });
  }
  // 6b. Suggest: questions for the most run queries of the log, for an admin to approve as verified queries.
  if (!pauseReason) {
    await stopIfCancelled();
    await suggestStage({ envelope, settings, ladder, emit });
  }
  // 7. Index: the search index follows every run that was not paused.
  if (!pauseReason) {
    await stopIfCancelled();
    await indexStage({ envelope, settings, dataSourcesService, resources, emit });
    await saveResources();
  }

  // 8. Finish
  const metrics = await computeDbEnrichmentMetrics(envelope.dataSourceId, settings);
  const percent = (value: number | null) => (value === null ? 'n/a' : `${Math.round(value * 100)}%`);
  if (pauseReason) {
    await dbEnrichmentRepository.pauseRun(envelope.runId, { reason: pauseReason, overallConfidence: metrics.confidence, doneObjects });
    await emit(`Paused: the ${PAUSE_REASON_TEXT[pauseReason]} limit was reached after ${processed}/${total} object(s). Resume to continue where it stopped.`);
    return;
  }
  await dbEnrichmentRepository.completeRun(envelope.runId, metrics.confidence);
  await emit(
    `Completed. Coverage ${percent(metrics.coverage)}, confidence ${percent(metrics.confidence)}, verified ${percent(metrics.verified)}; ${columnsResolvedTotal} column(s) described, ${columnsAmbiguousTotal} need review, ${questionsCreatedTotal} new question(s).`,
  );

  if (questionsCreatedTotal > 0) {
    await dispatchNotificationForRole({
      roleId: 'ADMIN',
      title: 'DB Enricher needs your input',
      body: `${questionsCreatedTotal} new question(s) on "${source.name}" after enrichment.`,
      href: null,
      eventType: 'db_enrichment',
      metadata: { dataSourceId: envelope.dataSourceId, runId: envelope.runId },
    }).catch(() => undefined);
  }
};

const QUESTION_DRAFT_SYSTEM_PROMPT = `You draft a short answer for a database documentation question.
The operator will edit and save it. You do not save anything.
Reply with the draft answer only: plain text, one or two short paragraphs, no markdown fences, no quotes, no preamble.
If candidates are listed, pick the best one or write a clearer equivalent.
Do not invent schema objects that were not provided.`;

const normalizeQuestionDraftAnswer = (raw: string): string => {
  const trimmed = raw.trim()
    .replace(/^```(?:\w+)?\s*/, '')
    .replace(/\s*```$/, '')
    .trim();
  return trimmed.replace(/^["']|["']$/g, '').trim();
};

const buildQuestionDraftUserContent = (
  question: DbEnrichmentQuestion,
  tablePurpose: string | null,
  siblingColumnMeanings: Array<{ columnName: string; meaning: string }>,
): string => {
  const lines = [
    `Kind: ${question.kind}`,
    `Object: ${question.objectType} ${question.objectName}${question.columnName ? `.${question.columnName}` : ''}`,
    `Question: ${question.question}`,
  ];
  if (tablePurpose) {
    lines.push(`Known table purpose: ${tablePurpose}`);
  }
  if (siblingColumnMeanings.length > 0) {
    lines.push('Already-known meanings of other columns on this table, for context:');
    for (const sibling of siblingColumnMeanings) {
      lines.push(`- ${sibling.columnName}: ${sibling.meaning}`);
    }
  }
  if (question.reason.length > 0) {
    lines.push('Why this was asked:');
    for (const reason of question.reason) {
      lines.push(`- ${reason}`);
    }
  }
  if (question.candidates.length > 0) {
    lines.push('Suggested candidates:');
    for (const candidate of question.candidates) {
      lines.push(`- ${candidate}`);
    }
  }
  return lines.join('\n');
};

/** Returns a draft answer for an open question. Does not persist. The operator edits and saves. */
export const draftQuestionAnswer = async (
  questionId: number,
  requestedModelId?: string,
): Promise<string> => {
  const question = await dbEnrichmentRepository.getQuestion(questionId);
  if (!question) {
    throw new HttpError(404, 'Question not found.');
  }
  if (question.status !== 'open') {
    throw new HttpError(409, 'Only open questions can receive an AI draft.');
  }

  const enrichmentSettings = await dbEnrichmentRepository.getSettings(question.dataSourceId);
  const modelId = assertAiAvailableForEnrichment(requestedModelId, enrichmentSettings.allowedModelIds);
  const settings = aiManager.getSettings();

  const knowledge = await dbEnrichmentRepository.getKnowledgeForObject(
    question.dataSourceId,
    question.objectType,
    question.objectName,
  );
  const siblingColumnMeanings = (knowledge?.columns ?? [])
    .filter((column) => column.columnName !== question.columnName && column.meaning && column.confidenceBasis !== 'unresolved')
    .map((column) => ({ columnName: column.columnName, meaning: column.meaning }));
  const userContent = buildQuestionDraftUserContent(question, knowledge?.tablePurpose ?? null, siblingColumnMeanings);
  const routeRequest = enrichmentSettings.allowedModelIds.length > 0 ? modelId : requestedModelId;

  let raw: string;
  try {
    raw = (await completeDraftTask({
      route: routeDraftTask('db-enrichment-question-draft', modelId, routeRequest, settings),
      messages: [{ role: 'user', content: userContent }],
      system: QUESTION_DRAFT_SYSTEM_PROMPT,
    })).text;
  } catch (error) {
    throw new HttpError(502, error instanceof Error ? error.message : 'Failed to generate a draft answer.');
  }

  const draft = normalizeQuestionDraftAnswer(raw);
  if (!draft) {
    throw new HttpError(502, 'The model returned an empty draft.');
  }
  return draft;
};
