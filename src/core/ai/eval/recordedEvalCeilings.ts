import passBarsJson from './passBars.json';
import latestResultsJson from './latestResults.json';
import {
  EVAL_BAR_KEYS,
  type AiAutonomyEvalCeilings,
  type EvalPassBars,
  type EvalRecordedResult,
} from '../../../shared/api/contracts/ai/evalAutonomy';
import { autonomyCeilings } from '../../../shared/lib/endo/evalAutonomy';

/**
 * #31 decision 20 — the checked-in pass bars (`passBars.json`, proposed defaults the owner may
 * change) and the latest live eval numbers (`latestResults.json`, written by
 * `npm run eval:endo -- --mode live --record`). The server caps a chat run's autonomy with them.
 */

const assertPassBars = (value: unknown): EvalPassBars => {
  const record = value as Record<string, { autopilotAt?: unknown; copilotAt?: unknown }>;
  EVAL_BAR_KEYS.forEach((key) => {
    const bar = record?.[key];
    if (typeof bar?.autopilotAt !== 'number' || typeof bar?.copilotAt !== 'number' || bar.copilotAt > bar.autopilotAt) {
      throw new Error(`passBars.json: "${key}" needs numbers autopilotAt >= copilotAt.`);
    }
  });
  return record as EvalPassBars;
};

export const EVAL_PASS_BARS: EvalPassBars = assertPassBars(passBarsJson);

export const RECORDED_EVAL_RESULTS: readonly EvalRecordedResult[] = (
  latestResultsJson as { results: EvalRecordedResult[] }
).results;

/** Ceiling per bar key from the checked-in bars and results. */
export const resolveRecordedEvalCeilings = (): AiAutonomyEvalCeilings => (
  autonomyCeilings(RECORDED_EVAL_RESULTS, EVAL_PASS_BARS)
);
