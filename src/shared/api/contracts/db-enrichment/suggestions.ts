import { z } from 'zod';

/**
 * #112 Phase 6c — verified-query suggestions from the database's query log: for the most run SELECT
 * shapes a model wrote a question (it saw only the shape, every value replaced by `?`). Nothing is an
 * example for the SQL Console until an admin approves it, which saves a verified query; a rejected
 * shape is not suggested again.
 */

export const DB_ENRICHMENT_SUGGESTION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const dbEnrichmentSuggestionStatusSchema = z.enum(DB_ENRICHMENT_SUGGESTION_STATUSES);
export type DbEnrichmentSuggestionStatus = z.infer<typeof dbEnrichmentSuggestionStatusSchema>;

export type DbEnrichmentQuerySuggestion = {
  id: number;
  dataSourceId: string;
  queryHash: string;
  /** The shape from the log; `?` marks a value the log did not keep. */
  sql: string;
  question: string;
  executions: number;
  status: DbEnrichmentSuggestionStatus;
  /** The verified query an approval saved. */
  verifiedQueryId: number | null;
  createdAt: string | null;
};

const id = z.number().int().min(1);
const dataSourceId = z.string().trim().min(1).max(200);

/** Body of `POST /api/db-enrichment/query-suggestions/approve`: the question and SQL as the admin left them. */
export const approveDbEnrichmentSuggestionInputSchema = z.object({
  dataSourceId,
  id,
  questionText: z.string().trim().min(1).max(2000),
  sql: z.string().trim().min(1).max(20_000),
}).strict();
export type ApproveDbEnrichmentSuggestionInput = z.infer<typeof approveDbEnrichmentSuggestionInputSchema>;

/** Body of `POST /api/db-enrichment/query-suggestions/reject`. */
export const rejectDbEnrichmentSuggestionInputSchema = z.object({ dataSourceId, id }).strict();

/**
 * Whether SQL still holds a `?` the log put in place of a value (outside strings, quoted names and
 * comments). Such SQL does not run; the admin writes a value in before approving.
 */
export const sqlHasValuePlaceholder = (sql: string): boolean => /\?/.test(sql
  .replace(/--[^\n]*/g, ' ')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/'(?:[^']|'')*'/g, "''")
  .replace(/"(?:[^"]|"")*"/g, '""')
  .replace(/\[[^\]]*\]/g, '[]')
  .replace(/`[^`]*`/g, '``'));
