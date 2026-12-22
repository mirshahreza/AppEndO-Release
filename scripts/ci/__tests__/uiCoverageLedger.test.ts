import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  UI_RUBRIC_VERSION,
  compareUiCoverage,
  discoverUiSurfaces,
  evidenceProblems,
  formatUiCoverageSummary,
  kindsWithoutColorModeSample,
  mergeUiCoverageLedger,
  readUiCoverageLedger,
  surfaceKindOf,
  type UiSurfaceRow,
} from '../uiCoverageLedger';

const repoRoot = path.resolve(__dirname, '../../..');

const goodEvidence = {
  screenshots: { desktop: 'users-r1-1440-default.png', phone: 'users-r1-390-default.png', ir: 'users-r1-1440-ir.png' },
  critic: 'STOP' as const,
  rubricVersion: UI_RUBRIC_VERSION,
  date: '2026-12-20',
};

describe('UI coverage ledger (#116 step 6a)', () => {
  const discovered = discoverUiSurfaces(repoRoot);
  const ledger = readUiCoverageLedger(repoRoot);

  it('lists every registry route and discovered surface, and nothing stale (run npm run ui:ledger)', () => {
    expect(ledger).not.toBeNull();
    const report = compareUiCoverage(discovered, ledger!);
    expect({ missing: report.missing, stale: report.stale }).toEqual({ missing: [], stale: [] });
  });

  it('accepts a passed row only with evidence for the current rubric', () => {
    const report = compareUiCoverage(discovered, ledger!);
    expect(report.invalid).toEqual([]);
    expect(ledger!.rubricVersion).toBe(UI_RUBRIC_VERSION);
  });

  it('has a Dim and Dark sample for every surface kind', () => {
    expect(kindsWithoutColorModeSample(ledger!)).toEqual([]);
  });

  it('covers all route bindings', () => {
    const routes = discovered.filter((row) => row.kind === 'route');
    expect(routes.length).toBeGreaterThanOrEqual(40);
    expect(routes.map((row) => row.id)).toContain('route:/studio/workflows/edit/*');
  });
});

describe('UI coverage ledger rules', () => {
  const row = (overrides: Partial<UiSurfaceRow>): UiSurfaceRow => ({
    id: 'route:/studio/users',
    kind: 'route',
    source: 'x.json',
    status: 'open',
    ...overrides,
  });

  it('finds the surface kind from the primitive a file renders', () => {
    expect(surfaceKindOf('return <CreateEditModalShell isOpen />;')).toBe('dialog');
    expect(surfaceKindOf('<ConfirmDialogShell />')).toBe('confirm');
    expect(surfaceKindOf('<StepWizardShell steps={s} />')).toBe('wizard');
    expect(surfaceKindOf('const split = useInspectorRailSplit(width);')).toBe('inspector');
    expect(surfaceKindOf('<AppButton />')).toBeNull();
  });

  it('rejects a pass without evidence, with an old rubric, or with a missing capture', () => {
    expect(evidenceProblems(row({ status: 'open' }))).toEqual([]);
    expect(evidenceProblems(row({ status: 'passed' }))).toEqual(['passed without evidence']);
    expect(evidenceProblems(row({ status: 'passed', evidence: goodEvidence }))).toEqual([]);
    expect(evidenceProblems(row({
      status: 'passed',
      evidence: { ...goodEvidence, rubricVersion: 0, screenshots: { desktop: 'a.png' }, date: 'today' },
    }))).toEqual([
      `rubric version 0 is not the current ${UI_RUBRIC_VERSION}; pass it again`,
      'no phone screenshot',
      'no ir screenshot',
      'no pass date (YYYY-MM-DD)',
    ]);
  });

  it('refresh keeps passes, adds new surfaces and drops removed ones', () => {
    const previous = {
      $comment: '',
      rubricVersion: UI_RUBRIC_VERSION,
      surfaces: [
        row({ status: 'passed', evidence: goodEvidence }),
        row({ id: 'dialog:src/gone.tsx', kind: 'dialog', source: 'src/gone.tsx' }),
      ],
    };
    const next = mergeUiCoverageLedger(
      [row({}), row({ id: 'dialog:src/new.tsx', kind: 'dialog', source: 'src/new.tsx' })],
      previous,
    );
    expect(next.surfaces.map((r) => `${r.id}:${r.status}`)).toEqual([
      'route:/studio/users:passed',
      'dialog:src/new.tsx:open',
    ]);
  });

  it('reports in numbers', () => {
    const ledger = mergeUiCoverageLedger([row({}), row({ id: 'dialog:a.tsx', kind: 'dialog' })], null);
    ledger.surfaces[0] = { ...ledger.surfaces[0]!, status: 'passed', evidence: goodEvidence };
    const report = compareUiCoverage(ledger.surfaces, ledger);
    expect(formatUiCoverageSummary(report)).toBe('UI coverage: 1 of 2 surfaces passed (dialog 0/1 · route 1/1).');
  });
});
