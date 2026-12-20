import { z } from 'zod';
import { dbEnrichmentObjectTypeSchema } from './knowledge';

export const dbEnrichmentQuestionKindSchema = z.enum([
  'column_meaning',
  'value_glossary',
  'relation_intent',
  'table_purpose',
]);
export type DbEnrichmentQuestionKind = z.infer<typeof dbEnrichmentQuestionKindSchema>;

export const dbEnrichmentQuestionStatusSchema = z.enum(['open', 'answered', 'dismissed']);
export type DbEnrichmentQuestionStatus = z.infer<typeof dbEnrichmentQuestionStatusSchema>;

export const dbEnrichmentQuestionSchema = z.object({
  id: z.number(),
  dataSourceId: z.string(),
  runId: z.number().nullable(),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string(),
  columnName: z.string().nullable(),
  kind: dbEnrichmentQuestionKindSchema,
  question: z.string(),
  reason: z.array(z.string()).default([]),
  candidates: z.array(z.string()).default([]),
  status: dbEnrichmentQuestionStatusSchema,
  answer: z.string().nullable(),
  answeredBy: z.number().nullable(),
  answeredAt: z.string().nullable(),
  createdAt: z.string().nullable(),
}).strict();
export type DbEnrichmentQuestion = z.infer<typeof dbEnrichmentQuestionSchema>;

export const answerDbEnrichmentQuestionInputSchema = z.object({
  answer: z.string().min(1),
}).strict();
type AnswerDbEnrichmentQuestionInput = z.infer<typeof answerDbEnrichmentQuestionInputSchema>;

export const draftDbEnrichmentQuestionInputSchema = z.object({
  modelId: z.string().min(1).optional(),
}).strict();
type DraftDbEnrichmentQuestionInput = z.infer<typeof draftDbEnrichmentQuestionInputSchema>;

const dismissDbEnrichmentQuestionInputSchema = z.object({}).strict();

/**
 * #112 Phase 3 — how a question is best answered: confirm the engine's own guess with one click,
 * pick one of its candidates, or write the meaning.
 */
export const dbEnrichmentAnswerTypeSchema = z.enum(['confirm', 'choice', 'text']);
export type DbEnrichmentAnswerType = z.infer<typeof dbEnrichmentAnswerTypeSchema>;

/** One open question in the review queue, with what the engine already guessed. */
export const dbEnrichmentReviewMemberSchema = z.object({
  questionId: z.number(),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string(),
  columnName: z.string().nullable(),
  kind: dbEnrichmentQuestionKindSchema,
  question: z.string(),
  reason: z.array(z.string()),
  candidates: z.array(z.string()),
  /** The engine's own unsure description, when it has one. */
  draft: z.string().nullable(),
  /** The hint a person gave for the last "try again". */
  hint: z.string().nullable(),
  importance: z.number().nullable(),
  confidence: z.number().nullable(),
  /** Importance × uncertainty: the higher, the sooner it is worth a person's time. */
  priority: z.number(),
  answerType: dbEnrichmentAnswerTypeSchema,
}).strict();
export type DbEnrichmentReviewMember = z.infer<typeof dbEnrichmentReviewMemberSchema>;

/** Similar questions (the same column name and kind across objects), answered together or one by one. */
export const dbEnrichmentReviewGroupSchema = z.object({
  key: z.string(),
  kind: dbEnrichmentQuestionKindSchema,
  columnName: z.string().nullable(),
  /** The members' priorities summed: answering a big group saves the most work. */
  priority: z.number(),
  members: z.array(dbEnrichmentReviewMemberSchema).min(1),
}).strict();
export type DbEnrichmentReviewGroup = z.infer<typeof dbEnrichmentReviewGroupSchema>;

export const dbEnrichmentReviewQueueSchema = z.object({
  dataSourceId: z.string(),
  openQuestions: z.number(),
  groups: z.array(dbEnrichmentReviewGroupSchema),
}).strict();
export type DbEnrichmentReviewQueue = z.infer<typeof dbEnrichmentReviewQueueSchema>;

/**
 * #112 Phase 3 — what a person does with one or more questions:
 * - `answer`: the text in `answer` is the meaning of every one of them;
 * - `confirm`: each one's own draft is right;
 * - `retry`: describe them again with the person's `hint`;
 * - `out-of-scope`: their objects are not worth describing (an exact out-of-scope pattern is added);
 * - `dismiss`: close them without an answer.
 */
export const dbEnrichmentReviewActionSchema = z.enum(['answer', 'confirm', 'retry', 'out-of-scope', 'dismiss']);
export type DbEnrichmentReviewAction = z.infer<typeof dbEnrichmentReviewActionSchema>;

export const reviewDbEnrichmentQuestionsInputSchema = z.object({
  dataSourceId: z.string().trim().min(1),
  questionIds: z.array(z.number().int().positive()).min(1).max(500),
  action: dbEnrichmentReviewActionSchema,
  answer: z.string().trim().max(4000).optional(),
  hint: z.string().trim().max(1000).optional(),
  /** `retry` only: the model of the run that tries again. */
  modelId: z.string().trim().min(1).optional(),
}).strict()
  .refine((input) => input.action !== 'answer' || Boolean(input.answer), { message: 'An answer needs its text.', path: ['answer'] })
  .refine((input) => input.action !== 'retry' || Boolean(input.hint), { message: 'Trying again needs a hint.', path: ['hint'] });
export type ReviewDbEnrichmentQuestionsInput = z.input<typeof reviewDbEnrichmentQuestionsInputSchema>;

export const dbEnrichmentReviewSkipReasonSchema = z.enum(['not-found', 'not-open', 'other-data-source', 'no-draft']);
export type DbEnrichmentReviewSkipReason = z.infer<typeof dbEnrichmentReviewSkipReasonSchema>;

export const dbEnrichmentReviewResultSchema = z.object({
  /** Questions this action settled (answered, confirmed, closed or sent to try again). */
  done: z.number(),
  skipped: z.array(z.object({ questionId: z.number(), reason: dbEnrichmentReviewSkipReasonSchema }).strict()),
  /** Columns of other objects that an answer also described. */
  propagated: z.number(),
  /** `retry`: the run that tries again. */
  runId: z.number().nullable(),
}).strict();
export type DbEnrichmentReviewResult = z.infer<typeof dbEnrichmentReviewResultSchema>;
