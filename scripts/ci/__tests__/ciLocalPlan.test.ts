import { describe, expect, it } from 'vitest';
import {
  CI_LOCAL_CHECK_KEYS,
  formatShellExports,
  planCiLocalFromChangedFiles,
  resolveCiLocalTier,
} from '../ciLocalPlan';

describe('planCiLocalFromChangedFiles', () => {
  it('runs no checks for documentation-only diffs', () => {
    const plan = planCiLocalFromChangedFiles(['docs/developer/testing.md', 'specs/optional-product/README.md']);
    for (const key of CI_LOCAL_CHECK_KEYS) {
      expect(plan.checks[key]).toBe(false);
    }
    expect(plan.needsSqlServer).toBe(false);
  });

  it('runs typecheck and unit for a client feature change but skips SQL checks', () => {
    const plan = planCiLocalFromChangedFiles(['src/features/dashboard/ui/DashboardPage.tsx'], { tier: 'batch' });
    expect(plan.checks.typecheck).toBe(true);
    expect(plan.checks.unit).toBe(true);
    expect(plan.checks.build).toBe(true);
    expect(plan.checks.modelColumnsDb).toBe(false);
    expect(plan.checks.mssqlE2e).toBe(false);
    expect(plan.checks.prodReady).toBe(false);
    expect(plan.needsSqlServer).toBe(false);
  });

  it('runs all checks when the schema baseline changes', () => {
    const plan = planCiLocalFromChangedFiles(['changes/baseline/0000_baseline.sql'], { tier: 'batch' });
    for (const key of CI_LOCAL_CHECK_KEYS) {
      expect(plan.checks[key]).toBe(true);
    }
    expect(plan.needsSqlServer).toBe(true);
  });

  it('forces prod ready and build for server routes but not full e2e on narrow server util', () => {
    const plan = planCiLocalFromChangedFiles(['src/server/utils/foo.ts'], { tier: 'batch' });
    expect(plan.checks.mssqlE2e).toBe(true);
    expect(plan.checks.prodReady).toBe(true);
    expect(plan.checks.build).toBe(true);
  });

  it('honors CI_LOCAL_FULL', () => {
    const plan = planCiLocalFromChangedFiles(['docs/readme.md'], { full: true });
    expect(plan.checks.mssqlE2e).toBe(true);
    expect(plan.mode).toBe('full');
  });

  it('exports shell variables for run-local.sh', () => {
    const plan = planCiLocalFromChangedFiles(['src/shared/ui/AppButton.tsx']);
    const shell = formatShellExports(plan);
    expect(shell).toContain('CI_LOCAL_RUN_TYPECHECK=1');
    expect(shell).toContain('CI_LOCAL_NEEDS_SQL=0');
    expect(shell).toMatch(/CI_LOCAL_PLAN_SUMMARY='/);
  });

  it('PR tier (default) runs only typecheck and unit and never needs SQL Server', () => {
    for (const files of [['src/server/utils/foo.ts'], ['changes/baseline/0000_baseline.sql'], ['package.json']]) {
      const plan = planCiLocalFromChangedFiles(files);
      expect(plan.tier).toBe('pr');
      expect(plan.checks.typecheck).toBe(true);
      expect(plan.checks.unit).toBe(true);
      expect(plan.checks.build).toBe(false);
      expect(plan.checks.modelColumnsDb).toBe(false);
      expect(plan.checks.mssqlE2e).toBe(false);
      expect(plan.checks.prodReady).toBe(false);
      expect(plan.needsSqlServer).toBe(false);
      expect(plan.skipReasons.mssqlE2e ?? plan.skipReasons.build).toMatch(/batch/);
    }
  });

  it('PR tier still skips everything for documentation-only diffs', () => {
    const plan = planCiLocalFromChangedFiles(['docs/developer/testing.md']);
    expect(plan.mode).toBe('selective');
    expect(CI_LOCAL_CHECK_KEYS.some((k) => plan.checks[k])).toBe(false);
  });

  it('--full runs all six in either tier', () => {
    const plan = planCiLocalFromChangedFiles(['src/features/x.ts'], { full: true, tier: 'pr' });
    for (const key of CI_LOCAL_CHECK_KEYS) expect(plan.checks[key]).toBe(true);
    expect(plan.needsSqlServer).toBe(true);
  });

  it('exports the tier for run-local.sh', () => {
    expect(formatShellExports(planCiLocalFromChangedFiles(['src/a.ts']))).toContain('CI_LOCAL_PLAN_TIER=pr');
    expect(formatShellExports(planCiLocalFromChangedFiles(['src/a.ts'], { tier: 'batch' }))).toContain(
      'CI_LOCAL_PLAN_TIER=batch',
    );
  });

  it('resolves the tier from --batch or CI_LOCAL_TIER', () => {
    expect(resolveCiLocalTier({}, ['node', 'x'])).toBe('pr');
    expect(resolveCiLocalTier({}, ['node', 'x', '--batch'])).toBe('batch');
    expect(resolveCiLocalTier({ CI_LOCAL_TIER: 'batch' }, ['node', 'x'])).toBe('batch');
  });
});
