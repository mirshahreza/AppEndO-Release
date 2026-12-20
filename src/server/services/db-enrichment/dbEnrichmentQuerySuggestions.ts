import { z } from 'zod';
import type {
  ApproveDbEnrichmentSuggestionInput,
  DbEnrichmentQuerySuggestion,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import { sqlHasValuePlaceholder } from '../../../shared/api/contracts/db-enrichment';
import type { VerifiedQuery } from '../../../shared/api/contracts/verified-queries';
import type { DraftTaskRoute } from '../ai/localModels/draftTasks';
import { completeDraftTask } from '../ai/localModels/structuredDraft';
import { isAiBudgetExceededError } from '../../../core/ai/usage/aiUsageMeter';
import { HttpError } from '../../errors/HttpError';
import * as queryPatternRepository from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { QueryPattern } from '../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import * as suggestionRepository from '../../domain/db-enrichment/dbEnrichmentQuerySuggestionRepository';
import { hashQueryText, normalizeQueryText } from './dbEnrichmentQueryLog';

/**
 * #112 Phase 6c — verified-query suggestions from the query log. For the most run SELECT shapes not
 * yet suggested, the run's cheapest model writes one English question each; the model sees only the
 * shape (every value already replaced by `?`), nothing from the data. An admin approves (a verified
 * query is saved, so the SQL Console uses it as an example), edits or rejects each suggestion.
 */

const BATCH_SIZE = 10;
const SHAPE_CHARS = 1500;

const answerSchema = z.object({
  questions: z.array(z.object({ index: z.number().int().min(1), question: z.string().trim().min(1).max(500) })),
});
type SuggestionAnswer = z.infer<typeof answerSchema>;

export const SUGGESTION_SYSTEM_PROMPT = `You write the business question a database query answers.
You get numbered SQL query shapes taken from the database's query log; every value was replaced by ?.
For each shape write one short English question a business user would ask that this query answers.
Where the shape has ?, say "a given ..." (for example "a given customer") instead of a value.
Use business words, not table or column names, where the names make the meaning clear; do not mention SQL.
Reply with JSON only: {"questions":[{"index":1,"question":"..."}]}, one entry per shape.`;

export const buildSuggestionUserContent = (shapes: QueryPattern[]): string => shapes
  .map((shape, position) => `${position + 1}. ${shape.queryText.slice(0, SHAPE_CHARS)}`)
  .join('\n\n');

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

/**
 * The SELECT shapes to suggest: the most run first, the first `limit` of them, without shapes
 * already suggested or already saved as a verified query of this data source.
 */
export const pickSuggestionShapes = (
  patterns: QueryPattern[],
  known: Set<string>,
  limit: number,
): QueryPattern[] => patterns
  .filter((pattern) => pattern.statementKind === 'SELECT')
  .sort((a, b) => b.executions - a.executions)
  .slice(0, limit)
  .filter((pattern) => !known.has(pattern.queryHash));

export type SuggestContext = {
  dataSourceId: string;
  runId: number | null;
  settings: DbEnrichmentSettings;
  /** The run's models, cheapest first. */
  ladder: DraftTaskRoute[];
  emit: (message: string) => Promise<void>;
  /** Verified SQL queries of every data source (their shapes are not suggested again). */
  listVerifiedSql: () => Promise<VerifiedQuery[]>;
  /** For tests: replaces the model call. */
  ask?: (system: string, userContent: string, route: DraftTaskRoute) => Promise<SuggestionAnswer | null>;
};

export type SuggestResult = { considered: number; suggested: number; failed: number };

const askBatch = async (ctx: SuggestContext, shapes: QueryPattern[]): Promise<SuggestionAnswer | null> => {
  const userContent = buildSuggestionUserContent(shapes);
  for (const route of ctx.ladder) {
    try {
      if (ctx.ask) {
        const answer = await ctx.ask(SUGGESTION_SYSTEM_PROMPT, userContent, route);
        if (answer) return answer;
        continue;
      }
      const completion = await completeDraftTask({
        route,
        messages: [{ role: 'user', content: userContent }],
        system: SUGGESTION_SYSTEM_PROMPT,
        schema: answerSchema,
        schemaName: 'query_questions',
      });
      const parsed = answerSchema.safeParse(completion.value ?? extractJson(completion.text));
      if (parsed.success) return parsed.data;
    } catch (error) {
      if (isAiBudgetExceededError(error)) throw error;
      await ctx.emit(`Model ${route.modelId} failed on query questions (${error instanceof Error ? error.message.slice(0, 200) : 'error'}).`);
    }
  }
  return null;
};

export const suggestVerifiedQueries = async (ctx: SuggestContext): Promise<SuggestResult> => {
  const limit = ctx.settings.queryLog.suggestQuestions;
  if (!ctx.settings.queryLog.enabled || limit <= 0 || ctx.ladder.length === 0) return { considered: 0, suggested: 0, failed: 0 };
  const patterns = await queryPatternRepository.listQueryPatterns(ctx.dataSourceId);
  await suggestionRepository.refreshPendingExecutions(ctx.dataSourceId, new Map(patterns.map((pattern) => [pattern.queryHash, pattern.executions])));
  const known = await suggestionRepository.suggestedHashes(ctx.dataSourceId);
  for (const query of await ctx.listVerifiedSql()) {
    if (query.answer.kind === 'sql' && query.answer.dataSourceId === ctx.dataSourceId) {
      known.add(hashQueryText(normalizeQueryText(query.answer.sql)));
    }
  }
  const shapes = pickSuggestionShapes(patterns, known, limit);
  let suggested = 0;
  let failed = 0;
  for (let start = 0; start < shapes.length; start += BATCH_SIZE) {
    const batch = shapes.slice(start, start + BATCH_SIZE);
    const answer = await askBatch(ctx, batch);
    const byIndex = new Map((answer?.questions ?? []).map((entry) => [entry.index, entry.question]));
    const rows = batch.flatMap((shape, position) => {
      const question = byIndex.get(position + 1);
      return question ? [{ queryHash: shape.queryHash, queryText: shape.queryText, questionText: question, executions: shape.executions }] : [];
    });
    await suggestionRepository.insertQuerySuggestions(ctx.dataSourceId, ctx.runId, rows);
    suggested += rows.length;
    failed += batch.length - rows.length;
  }
  return { considered: shapes.length, suggested, failed };
};

type ApproveDeps = {
  saveVerifiedQuery: (input: { questionText: string; dataSourceId: string; sql: string }) => Promise<{ id: number }>;
};

/** Saves the suggestion, as the admin left it, as a verified query; the suggestion is marked approved. */
export const approveQuerySuggestion = async (
  input: ApproveDbEnrichmentSuggestionInput,
  userId: number | null,
  deps: ApproveDeps,
): Promise<{ suggestion: DbEnrichmentQuerySuggestion; verifiedQueryId: number }> => {
  const suggestion = await suggestionRepository.getQuerySuggestion(input.dataSourceId, input.id);
  if (!suggestion) throw new HttpError(404, 'Suggestion not found.');
  if (suggestion.status !== 'pending') throw new HttpError(409, `The suggestion was already ${suggestion.status}.`);
  if (sqlHasValuePlaceholder(input.sql)) {
    throw new HttpError(400, 'Write a value in place of each ? before approving: the log does not keep values.');
  }
  const saved = await deps.saveVerifiedQuery({ questionText: input.questionText, dataSourceId: input.dataSourceId, sql: input.sql });
  await suggestionRepository.setQuerySuggestionStatus(suggestion.id, 'approved', {
    userId,
    verifiedQueryId: saved.id,
    questionText: input.questionText,
  });
  return { suggestion: { ...suggestion, status: 'approved', question: input.questionText, verifiedQueryId: saved.id }, verifiedQueryId: saved.id };
};

export const rejectQuerySuggestion = async (dataSourceId: string, id: number, userId: number | null): Promise<void> => {
  const suggestion = await suggestionRepository.getQuerySuggestion(dataSourceId, id);
  if (!suggestion) throw new HttpError(404, 'Suggestion not found.');
  if (suggestion.status !== 'pending') throw new HttpError(409, `The suggestion was already ${suggestion.status}.`);
  await suggestionRepository.setQuerySuggestionStatus(id, 'rejected', { userId });
};
