import { buildPageLoadProfileCoreMetrics } from './buildCoreMetrics';
import { computePageLoadProfileTotals } from './computeTotals';
import type { PageLoadProfileSnapshot } from './types';

export type PageLoadProfileVerifyIssue = {
  code: string;
  message: string;
  expected?: number;
  actual?: number;
};

export type PageLoadProfileVerifyReport = {
  ok: boolean;
  issues: PageLoadProfileVerifyIssue[];
  totals: ReturnType<typeof computePageLoadProfileTotals>;
  metrics: ReturnType<typeof buildPageLoadProfileCoreMetrics>;
};

const within = (a: number, b: number, toleranceMs = 2): boolean => Math.abs(a - b) <= toleranceMs;

/** Cross-check core metrics against totals math. */
export const verifyPageLoadProfileDisplay = (
  rawSnapshot: PageLoadProfileSnapshot,
): PageLoadProfileVerifyReport => {
  const issues: PageLoadProfileVerifyIssue[] = [];
  const totals = computePageLoadProfileTotals(rawSnapshot);
  const metrics = buildPageLoadProfileCoreMetrics(rawSnapshot);

  if (!within(metrics.clientMs, totals.wallClockMs)) {
    issues.push({
      code: 'client-mismatch',
      message: 'Client ms must match total wall clock.',
      expected: totals.wallClockMs,
      actual: metrics.clientMs,
    });
  }

  if (!within(metrics.serverMs, totals.serverHandlerSumMs)) {
    issues.push({
      code: 'server-mismatch',
      message: 'Server ms must match server handler sum.',
      expected: totals.serverHandlerSumMs,
      actual: metrics.serverMs,
    });
  }

  return {
    ok: issues.length === 0,
    issues,
    totals,
    metrics,
  };
};