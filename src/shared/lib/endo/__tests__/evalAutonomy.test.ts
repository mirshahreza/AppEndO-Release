import { describe, expect, it } from 'vitest';
import type { EvalPassBars, EvalRecordedResult } from '../../../api/contracts/ai/evalAutonomy';
import {
  autonomyCeiling,
  autonomyCeilings,
  resolveRunAutonomyCeiling,
  resolveRunEvalBarKeys,
} from '../evalAutonomy';

const bar = { autopilotAt: 0.9, copilotAt: 0.6 };
const BARS: EvalPassBars = { coding: bar, 'core-guard': bar, workspace: bar, package: bar, 'package-code': bar, workflow: bar, sql: bar };
const coding = (subKind: EvalRecordedResult['subKind'], passed: number, total: number): EvalRecordedResult => (
  { kind: 'coding', subKind, model: 'm', passed, total, date: '2026-12-18' }
);

describe('#31 decision 20 — autonomy ceiling per kind', () => {
  it('pass rate at or above autopilotAt allows AUTOPILOT', () => {
    expect(autonomyCeiling('workspace', [coding('workspace', 9, 10)], BARS)).toMatchObject({ maxTier: 'AUTOPILOT', reason: 'meets-autopilot-bar', passRate: 0.9 });
  });

  it('between copilotAt and autopilotAt allows CO_PILOT at most', () => {
    expect(autonomyCeiling('workspace', [coding('workspace', 6, 10)], BARS)).toMatchObject({ maxTier: 'CO_PILOT', reason: 'below-autopilot-bar' });
    expect(autonomyCeiling('workspace', [coding('workspace', 8, 10)], BARS).maxTier).toBe('CO_PILOT');
  });

  it('below copilotAt allows ADVISOR_ONLY at most', () => {
    expect(autonomyCeiling('package-code', [coding('package-code', 0, 5)], BARS)).toMatchObject({ maxTier: 'ADVISOR_ONLY', reason: 'below-co-pilot-bar', passed: 0, total: 5 });
  });

  it('no live number leaves CO_PILOT as the ceiling (decision 3 default)', () => {
    const noLive: EvalRecordedResult = { kind: 'workflow', subKind: null, model: null, passed: null, total: null, date: null };
    expect(autonomyCeiling('workflow', [noLive], BARS)).toMatchObject({ maxTier: 'CO_PILOT', reason: 'no-live-number', passRate: null });
    expect(autonomyCeiling('sql', [], BARS).maxTier).toBe('CO_PILOT');
  });

  it('the whole coding set sums its sub-kinds; each bar key uses its own bar', () => {
    const results = [coding('core-guard', 5, 5), coding('workspace', 5, 5), coding('package', 3, 3), coding('package-code', 0, 5)];
    const ceilings = autonomyCeilings(results, { ...BARS, workspace: { autopilotAt: 1.01, copilotAt: 0.5 } });
    expect(ceilings.coding).toMatchObject({ passed: 13, total: 18, maxTier: 'CO_PILOT' });
    expect(ceilings['core-guard'].maxTier).toBe('AUTOPILOT');
    expect(ceilings.workspace.maxTier).toBe('CO_PILOT');
    expect(ceilings['package-code'].maxTier).toBe('ADVISOR_ONLY');
  });
});

describe('#31 decision 20 — run kind mapping', () => {
  const page = (path: string, pageKey?: string) => ({ path, pageLabel: 'Page', pageKey });

  it('maps pages to eval kinds', () => {
    expect(resolveRunEvalBarKeys(page('/us/studio/workflows/edit/x', 'workflows'))).toEqual(['workflow']);
    expect(resolveRunEvalBarKeys(page('/us/studio/workflow-designer/x'))).toEqual(['workflow']);
    expect(resolveRunEvalBarKeys(page('/us/studio/sql-console'))).toEqual(['sql']);
    expect(resolveRunEvalBarKeys(page('/us/studio/data-studio/edit/t'))).toEqual(['sql']);
    expect(resolveRunEvalBarKeys(page('/us/studio/server-functions', 'server-functions'))).toEqual(['workspace']);
    expect(resolveRunEvalBarKeys({ ...page('/us/studio/anything'), functionId: 'demo.fn' })).toEqual(['workspace']);
    expect(resolveRunEvalBarKeys(page('/us/studio/component-designer/p'))).toEqual(['workspace']);
    expect(resolveRunEvalBarKeys(page('/us/studio/package-manager', 'package-manager'))).toEqual(['package', 'package-code']);
  });

  it('any other page, or no page, uses the whole coding set', () => {
    expect(resolveRunEvalBarKeys(page('/us/studio/users', 'users'))).toEqual(['coding']);
    expect(resolveRunEvalBarKeys(undefined)).toEqual(['coding']);
  });

  it('a page of several kinds gets the lowest ceiling', () => {
    const ceilings = autonomyCeilings([coding('package', 3, 3), coding('package-code', 0, 5)], BARS);
    expect(resolveRunAutonomyCeiling(page('/us/studio/package-manager', 'package-manager'), ceilings)).toMatchObject({
      barKey: 'package-code',
      maxTier: 'ADVISOR_ONLY',
    });
  });
});
