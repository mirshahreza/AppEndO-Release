import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  EVAL_CODING_SUB_KINDS,
  type EvalBarKey,
  type EvalCodingSubKind,
  type EvalPassBars,
  type EvalRecordedResult,
  type EvalRecordedResults,
} from '../../src/shared/api/contracts/ai/evalAutonomy';
import { autonomyCeiling } from '../../src/shared/lib/endo/evalAutonomy';
import type { EndoEvalScore } from './score';

/**
 * #31 decision 20 — the eval's live numbers, recorded where the server reads them, and the
 * autonomy each kind gets from its pass bar.
 */

/** Checked in; the server caps the chat's autonomy with it (`src/core/ai/eval/recordedEvalCeilings.ts`). */
export const RECORDED_RESULTS_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../src/core/ai/eval/latestResults.json',
);

const isCodingSubKind = (value: string): value is EvalCodingSubKind => (
  (EVAL_CODING_SUB_KINDS as readonly string[]).includes(value)
);

/** One row per coding sub-kind, workflow and sql that ran: passed and total of this run. */
export const summarizeForRecord = (
  scores: readonly EndoEvalScore[],
  model: string,
  date: string,
  note?: string,
): EvalRecordedResult[] => {
  const rows = new Map<string, EvalRecordedResult>();
  scores.forEach((score) => {
    const subKind = score.kind === 'coding' && isCodingSubKind(score.area) ? score.area : null;
    const key = `${score.kind}:${subKind ?? ''}`;
    const row = rows.get(key) ?? { kind: score.kind, subKind, model, passed: 0, total: 0, date, ...(note ? { note } : {}) };
    row.passed = (row.passed ?? 0) + (score.passed ? 1 : 0);
    row.total = (row.total ?? 0) + 1;
    rows.set(key, row);
  });
  return [...rows.values()];
};

/** The recorded results with the rows of this run replacing the rows of the same kind and sub-kind. */
export const mergeRecordedResults = (
  previous: EvalRecordedResults,
  fresh: readonly EvalRecordedResult[],
): EvalRecordedResults => {
  const sameRow = (a: EvalRecordedResult, b: EvalRecordedResult) => a.kind === b.kind && a.subKind === b.subKind;
  const kept = previous.results.filter((row) => !fresh.some((candidate) => sameRow(candidate, row)));
  return { results: [...kept, ...fresh] };
};

export const readRecordedResults = (file = RECORDED_RESULTS_PATH): EvalRecordedResults => (
  JSON.parse(fs.readFileSync(file, 'utf8')) as EvalRecordedResults
);

export const writeRecordedResults = (data: EvalRecordedResults, file = RECORDED_RESULTS_PATH): void => {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
};

/** Why `--record` cannot run with these arguments, or null when it can. */
export const recordArgumentsProblem = (args: {
  mode: 'replay' | 'live';
  model?: string;
  only?: string[];
  verify: boolean;
  runsCoding: boolean;
}): string | null => {
  if (args.mode !== 'live') return '--record needs --mode live: replay scores the reference answers, not a model.';
  if (!args.model) return '--record needs --model <id>, so the record names the model it measured.';
  if (args.only) return '--record cannot run with --only: a pass bar is measured on the whole set of a kind.';
  if (args.runsCoding && !args.verify) return '--record of coding tasks needs --verify (typecheck and tests in a fresh worktree).';
  return null;
};

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * The report's autonomy lines: per bar key that ran, this run's pass rate, its bar and the
 * resulting ceiling. In replay the run scores reference answers, so the ceiling comes from the
 * recorded live numbers.
 */
export const formatAutonomyReport = (
  scores: readonly EndoEvalScore[],
  mode: 'replay' | 'live',
  recorded: EvalRecordedResults,
  bars: EvalPassBars,
): string[] => {
  const thisRun = summarizeForRecord(scores, 'this-run', 'this-run');
  const ranKinds = new Set(thisRun.map((row) => row.kind));
  const keys: EvalBarKey[] = [];
  if (ranKinds.has('coding')) {
    keys.push('coding', ...EVAL_CODING_SUB_KINDS.filter((subKind) => thisRun.some((row) => row.subKind === subKind)));
  }
  if (ranKinds.has('workflow')) keys.push('workflow');
  if (ranKinds.has('sql')) keys.push('sql');
  return keys.map((key) => {
    const bar = bars[key];
    const run = autonomyCeiling(key, thisRun, bars);
    const rate = run.passRate === null ? 'no tasks' : `${run.passed}/${run.total} (${percent(run.passRate)})`;
    const barText = `bar AUTOPILOT ≥ ${percent(bar.autopilotAt)}, CO_PILOT ≥ ${percent(bar.copilotAt)}`;
    if (mode === 'live') return `  ${key.padEnd(12)} ${rate.padEnd(12)} ${barText} → ceiling ${run.maxTier}`;
    const live = autonomyCeiling(key, recorded.results, bars);
    const liveText = live.passRate === null ? 'no live number' : `recorded live ${live.passed}/${live.total} (${percent(live.passRate)})`;
    return `  ${key.padEnd(12)} ${rate.padEnd(12)} ${barText} → ceiling ${live.maxTier} (${liveText})`;
  });
};
