import { z } from 'zod';
import type { SavedOperationReference } from '../api-catalog/types';

/**
 * #31 decision 16 — the verified-query library: a question that was answered correctly, saved with
 * how it was answered, so the assistant reuses it for the same or a similar question.
 *
 * - `operation`: a catalog operation (for example a Data API pivot) with its arguments, saved as a
 *   `SavedOperationReference` (decision 25). The regular-user path.
 * - `sql`: read-only SQL on a data source, for admins and developers only (decision 14); it runs
 *   only through `query_readonly` (read-only login, limits).
 */

export const VERIFIED_QUERY_ANSWER_KINDS = ['operation', 'sql'] as const;
export type VerifiedQueryAnswerKind = (typeof VERIFIED_QUERY_ANSWER_KINDS)[number];

export type VerifiedQueryAnswer =
  | { kind: 'operation'; reference: SavedOperationReference }
  | { kind: 'sql'; dataSourceId: string; sql: string };

export type VerifiedQuery = {
  id: number;
  question: { text: string; culture: string };
  alternateQuestions?: string[];
  answer: VerifiedQueryAnswer;
  edgeModelIds?: string[];
  verifiedBy: number;
  /** Username of `verifiedBy`, filled in by the list route. */
  verifiedByName?: string | null;
  verifiedAt: string;
  note?: string;
  updatedAt?: string | null;
};

export const VERIFIED_QUERY_TEXT_MAX = 2000;
export const VERIFIED_QUERY_SQL_MAX = 20000;
export const VERIFIED_QUERY_ALTERNATES_MAX = 20;

const questionText = z.string().trim().min(1).max(VERIFIED_QUERY_TEXT_MAX);
const alternateQuestions = z.array(questionText).max(VERIFIED_QUERY_ALTERNATES_MAX);
const note = z.string().trim().max(VERIFIED_QUERY_TEXT_MAX);

/**
 * Body of `POST /api/verified-queries`. Flat, so the chat approval form can show it: the answer is
 * `answerKind` plus `operationId` / `operationArguments` or `dataSourceId` / `sql`.
 */
export const saveVerifiedQueryInputSchema = z.object({
  questionText,
  culture: z.string().trim().min(1).max(32).optional(),
  alternateQuestions: alternateQuestions.optional(),
  answerKind: z.enum(VERIFIED_QUERY_ANSWER_KINDS),
  operationId: z.string().trim().min(1).max(200).optional(),
  operationArguments: z.record(z.string(), z.unknown()).optional(),
  dataSourceId: z.string().trim().min(1).max(200).optional(),
  sql: z.string().trim().min(1).max(VERIFIED_QUERY_SQL_MAX).optional(),
  edgeModelIds: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  note: note.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.answerKind === 'operation' && !value.operationId) {
    ctx.addIssue({ code: 'custom', path: ['operationId'], message: 'operationId is required when answerKind is operation.' });
  }
  if (value.answerKind === 'sql' && (!value.dataSourceId || !value.sql)) {
    ctx.addIssue({ code: 'custom', path: ['sql'], message: 'dataSourceId and sql are required when answerKind is sql.' });
  }
});
export type SaveVerifiedQueryInput = z.infer<typeof saveVerifiedQueryInputSchema>;

/** Body of `PATCH /api/verified-queries/:id`: the answer itself is never edited, only saved again. */
export const updateVerifiedQueryInputSchema = z.object({
  questionText: questionText.optional(),
  alternateQuestions: alternateQuestions.optional(),
  note: note.nullable().optional(),
}).strict();
export type UpdateVerifiedQueryInput = z.infer<typeof updateVerifiedQueryInputSchema>;

/** Culture of a question when the caller did not say: Arabic script reads as Persian, else English. */
export const guessVerifiedQueryCulture = (text: string): string => (/[\u0600-\u06ff]/.test(text) ? 'ir' : 'us');

/** One line naming what answers the question, for lists. */
export const verifiedQueryAnswerLabel = (answer: VerifiedQueryAnswer): string => (
  answer.kind === 'operation' ? answer.reference.operationId : `SQL · ${answer.dataSourceId}`
);
