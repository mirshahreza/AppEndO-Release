import { AI_AUTONOMY_TIERS, type AiAutonomyTier } from '../../api/contracts/ai/autonomyTiers';
import {
  EVAL_BAR_KEYS,
  EVAL_CODING_SUB_KINDS,
  type AiAutonomyEvalCeiling,
  type AiAutonomyEvalCeilings,
  type EvalBarKey,
  type EvalCodingSubKind,
  type EvalPassBars,
  type EvalRecordedResult,
} from '../../api/contracts/ai/evalAutonomy';
import { enrichPageContextFromPath, type AiPageContext } from '../../api/contracts/ai/pageContext';
import { STUDIO_PORTAL_SEGMENT } from '../../api/contracts/platform/mountConstants';

/**
 * #31 decision 20 — autonomy per kind of work, from the eval's live pass rates.
 * Pure: the server passes the checked-in bars and results; the chat gets the ceilings from
 * `GET /api/ai/mcp-access/me` and maps its page to a kind with `resolveRunEvalBarKeys`.
 */

const rank = (tier: AiAutonomyTier): number => AI_AUTONOMY_TIERS.indexOf(tier);

const isCodingSubKind = (key: EvalBarKey): key is EvalCodingSubKind => (
  (EVAL_CODING_SUB_KINDS as readonly string[]).includes(key)
);

const resultsFor = (barKey: EvalBarKey, results: readonly EvalRecordedResult[]): EvalRecordedResult[] => {
  if (barKey === 'coding') return results.filter((result) => result.kind === 'coding');
  if (isCodingSubKind(barKey)) return results.filter((result) => result.kind === 'coding' && result.subKind === barKey);
  return results.filter((result) => result.kind === barKey);
};

/** Live passes and tasks for a bar key; null when no live number is recorded. */
export const evalLiveTally = (
  barKey: EvalBarKey,
  results: readonly EvalRecordedResult[],
): { passed: number; total: number } | null => {
  const live = resultsFor(barKey, results).filter(
    (result) => result.passed !== null && result.total !== null && result.total > 0,
  );
  if (live.length === 0) return null;
  return {
    passed: live.reduce((sum, result) => sum + (result.passed ?? 0), 0),
    total: live.reduce((sum, result) => sum + (result.total ?? 0), 0),
  };
};

/**
 * The highest tier a kind of work may use: pass rate ≥ `autopilotAt` → AUTOPILOT; ≥ `copilotAt` →
 * CO_PILOT; below → ADVISOR_ONLY; no live number → CO_PILOT (the default, decision 3).
 */
export const autonomyCeiling = (
  barKey: EvalBarKey,
  results: readonly EvalRecordedResult[],
  bars: EvalPassBars,
): AiAutonomyEvalCeiling => {
  const bar = bars[barKey];
  const tally = evalLiveTally(barKey, results);
  if (!tally) {
    return { barKey, maxTier: 'CO_PILOT', reason: 'no-live-number', passed: null, total: null, passRate: null, bar };
  }
  const passRate = tally.passed / tally.total;
  const base = { barKey, passed: tally.passed, total: tally.total, passRate, bar };
  if (passRate >= bar.autopilotAt) return { ...base, maxTier: 'AUTOPILOT', reason: 'meets-autopilot-bar' };
  if (passRate >= bar.copilotAt) return { ...base, maxTier: 'CO_PILOT', reason: 'below-autopilot-bar' };
  return { ...base, maxTier: 'ADVISOR_ONLY', reason: 'below-co-pilot-bar' };
};

/** The ceiling of every bar key. */
export const autonomyCeilings = (
  results: readonly EvalRecordedResult[],
  bars: EvalPassBars,
): AiAutonomyEvalCeilings => Object.fromEntries(
  EVAL_BAR_KEYS.map((key) => [key, autonomyCeiling(key, results, bars)]),
) as AiAutonomyEvalCeilings;

/**
 * Which eval kinds a chat run does, from its page — the one mapping table. A page whose work can
 * be of several kinds lists each; the run gets the lowest of their ceilings. Core-guarded files are
 * not a page: the write guard refuses them at any tier, so `core-guard` is measured but never
 * selected here. Any other page uses the whole coding set (`coding`).
 */
export const RUN_EVAL_KIND_RULES: readonly { pages: readonly string[]; barKeys: readonly EvalBarKey[] }[] = [
  { pages: ['workflows', 'workflow-designer'], barKeys: ['workflow'] },
  { pages: ['sql-console', 'data-studio'], barKeys: ['sql'] },
  { pages: ['server-functions', 'client-components', 'component-designer'], barKeys: ['workspace'] },
  { pages: ['package-manager', 'packages'], barKeys: ['package', 'package-code'] },
];

export const DEFAULT_RUN_EVAL_BAR_KEYS: readonly EvalBarKey[] = ['coding'];

const studioPageSegment = (path: string | undefined): string | undefined => {
  const match = (path ?? '').match(new RegExp(`/${STUDIO_PORTAL_SEGMENT}/([^/?#]+)`, 'i'));
  return match?.[1]?.toLowerCase();
};

export const resolveRunEvalBarKeys = (pageContext: AiPageContext | null | undefined): readonly EvalBarKey[] => {
  if (!pageContext) return DEFAULT_RUN_EVAL_BAR_KEYS;
  const enriched = enrichPageContextFromPath(pageContext);
  const candidates = [enriched.pageKey?.trim().toLowerCase(), studioPageSegment(enriched.path)]
    .filter((value): value is string => Boolean(value));
  const rule = RUN_EVAL_KIND_RULES.find((entry) => entry.pages.some((page) => candidates.includes(page)));
  return rule?.barKeys ?? DEFAULT_RUN_EVAL_BAR_KEYS;
};

/** The lowest of several ceilings (the first one wins a tie). */
export const lowestAutonomyCeiling = (ceilings: readonly AiAutonomyEvalCeiling[]): AiAutonomyEvalCeiling => (
  ceilings.reduce((lowest, ceiling) => (rank(ceiling.maxTier) < rank(lowest.maxTier) ? ceiling : lowest))
);

/** The ceiling of a chat run on this page. */
export const resolveRunAutonomyCeiling = (
  pageContext: AiPageContext | null | undefined,
  ceilings: AiAutonomyEvalCeilings,
): AiAutonomyEvalCeiling => lowestAutonomyCeiling(resolveRunEvalBarKeys(pageContext).map((key) => ceilings[key]));
