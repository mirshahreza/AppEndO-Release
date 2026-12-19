import type { AiAutonomyTier } from './autonomyTiers';

/**
 * #31 decision 20 — a pass bar per kind of coding sets how much the assistant may apply on its
 * own. The EndO eval (`scripts/endoEval/`) measures a pass rate per kind; the bars and the latest
 * live numbers are checked in under `src/core/ai/eval/`; the chat's autonomy is capped by the
 * ceiling of the kind of work a run does.
 */

/** Sub-kinds of the coding tasks (`scripts/endoEval/tasks.ts` areas). */
export const EVAL_CODING_SUB_KINDS = ['core-guard', 'workspace', 'package', 'package-code'] as const;
export type EvalCodingSubKind = typeof EVAL_CODING_SUB_KINDS[number];

/** The eval's kinds (each has its own pass rate in the report). */
export const EVAL_KINDS = ['coding', 'workflow', 'sql'] as const;
export type EvalKind = typeof EVAL_KINDS[number];

/**
 * What a pass bar is set for: a coding sub-kind, the whole coding set (`coding`, for a run whose
 * kind of coding is not known up front), or a non-coding kind.
 */
export const EVAL_BAR_KEYS = ['coding', ...EVAL_CODING_SUB_KINDS, 'workflow', 'sql'] as const;
export type EvalBarKey = typeof EVAL_BAR_KEYS[number];

/** Pass rate (0–1) at or above which a tier may be offered. Below `copilotAt`: ADVISOR_ONLY at most. */
export type EvalPassBar = { autopilotAt: number; copilotAt: number };
export type EvalPassBars = Record<EvalBarKey, EvalPassBar>;

/** One recorded live result. `passed`/`total` are null while the kind has no live number yet. */
export type EvalRecordedResult = {
  kind: EvalKind;
  /** Coding only; null for the other kinds. */
  subKind: EvalCodingSubKind | null;
  model: string | null;
  passed: number | null;
  total: number | null;
  /** ISO date (YYYY-MM-DD) of the run. */
  date: string | null;
  note?: string;
};

export type EvalRecordedResults = { results: EvalRecordedResult[] };

export type EvalCeilingReason =
  | 'no-live-number'
  | 'below-co-pilot-bar'
  | 'below-autopilot-bar'
  | 'meets-autopilot-bar';

/** The highest tier a kind of work may use, and why. */
export type AiAutonomyEvalCeiling = {
  barKey: EvalBarKey;
  maxTier: AiAutonomyTier;
  reason: EvalCeilingReason;
  passed: number | null;
  total: number | null;
  /** 0–1; null with no live number. */
  passRate: number | null;
  bar: EvalPassBar;
};

export type AiAutonomyEvalCeilings = Record<EvalBarKey, AiAutonomyEvalCeiling>;
