/**
 * UI coverage ledger (#116 step 6a): the list of every UI surface lives in the repo, and a test
 * decides when step 6 is done.
 *
 * Surfaces are discovered, never typed by hand:
 * - **route**: every platform route binding (`src/config/platform-registry/route-bindings`), with
 *   its page module; `…/edit/*` bindings are the nested editors.
 * - **in-page**: every source file that renders a shared overlay primitive (dialog, wizard,
 *   confirm, drawer, floating panel) or uses the inspector rail. One row per file.
 *
 * Each row is `open` until a touchstone pass marks it `passed` with evidence (screenshots, critic
 * verdict, rubric version, date). `npm run ui:ledger` refreshes the rows from the code and keeps
 * status and evidence; `scripts/ci/__tests__/uiCoverageLedger.test.ts` fails on a missing or stale
 * row and on a pass without evidence.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const UI_COVERAGE_LEDGER_RELATIVE_PATH = 'scripts/ci/ui-coverage-ledger.json';

/**
 * Touchstone rubric version (ui-design-system §11). Version 1: guards, rubric R1–R14, desktop,
 * phone and `ir` screenshots. Step 7 (Light/Dim/Dark) is recorded as a sample instead of a new
 * version: colors come from one palette, so at least one passed row of every kind carries `dim`
 * and `dark` captures (`kindsWithoutColorModeSample`). Raising the version opens all rows again.
 */
export const UI_RUBRIC_VERSION = 1;

export const REQUIRED_SCREENSHOTS_BY_RUBRIC: Record<number, readonly string[]> = {
  1: ['desktop', 'phone', 'ir'],
};

export type UiSurfaceKind = 'route' | 'dialog' | 'wizard' | 'confirm' | 'drawer' | 'panel' | 'inspector';

export type UiSurfaceEvidence = {
  /** Capture name → screenshot path (`{pageKey}-r{round}-{width}-{state}.png`, appendo-ui SKILL). */
  screenshots: Record<string, string>;
  /** Final critic verdict of the review/responsive round. */
  critic: 'STOP';
  rubricVersion: number;
  /** ISO date of the pass (YYYY-MM-DD). */
  date: string;
  note?: string;
};

export type UiSurfaceRow = {
  id: string;
  kind: UiSurfaceKind;
  /** Repo-relative file the surface comes from. */
  source: string;
  pageKey?: string;
  route?: string;
  status: 'open' | 'passed';
  evidence?: UiSurfaceEvidence;
};

export type UiCoverageLedger = {
  $comment: string;
  rubricVersion: number;
  surfaces: UiSurfaceRow[];
};

/** In-page overlay primitives → surface kind. The primitives' own files are not surfaces. */
export const UI_SURFACE_PRIMITIVES: ReadonlyArray<{ kind: UiSurfaceKind; pattern: RegExp; owner: string }> = [
  { kind: 'dialog', pattern: /<(?:CreateEditModalShell|AppDialogShell|DesignerDialog)\b/, owner: 'src/shared/ui' },
  { kind: 'wizard', pattern: /<StepWizardShell\b/, owner: 'src/shared/ui/StepWizardShell.tsx' },
  { kind: 'confirm', pattern: /<ConfirmDialogShell\b/, owner: 'src/shared/ui/ConfirmDialogShell.tsx' },
  { kind: 'drawer', pattern: /<HDrawer\b/, owner: 'src/shared/ui' },
  { kind: 'panel', pattern: /<FloatingPanelShell\b/, owner: 'src/shared/ui' },
  { kind: 'inspector', pattern: /\buseInspectorRailSplit\(/, owner: 'src/shared/ui/useInspectorRailSplit.ts' },
];

/** Files that define a primitive (not a surface of their own). */
const PRIMITIVE_DEFINITION_FILES: ReadonlySet<string> = new Set([
  'src/shared/ui/dialog/AppDialogShell.tsx',
  'src/shared/ui/CreateEditModalShell.tsx',
  'src/shared/ui/StepWizardShell.tsx',
  'src/shared/ui/ConfirmDialogShell.tsx',
]);

const SKIP_DIRECTORIES = new Set(['__tests__', '__snapshots__', 'node_modules']);


function listTsx(root: string, dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRECTORIES.has(entry.name)) out.push(...listTsx(root, relative));
    } else if (/\.tsx$/.test(entry.name) && !/\.(test|spec|stories)\.tsx$/.test(entry.name)) {
      out.push(relative);
    }
  }
  return out;
}

type RouteBindingFile = { mountId: string; routePattern: string; pageKey: string; enabled?: boolean };

export function discoverRouteSurfaces(repoRoot: string): UiSurfaceRow[] {
  const dir = 'src/config/platform-registry/route-bindings';
  return readdirSync(path.join(repoRoot, dir))
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const binding = JSON.parse(readFileSync(path.join(repoRoot, dir, name), 'utf8')) as RouteBindingFile;
      const route = `/${binding.mountId}${binding.routePattern ? `/${binding.routePattern}` : ''}`;
      return {
        id: `route:${route}`,
        kind: 'route' as const,
        source: `${dir}/${name}`,
        pageKey: binding.pageKey,
        route,
        status: 'open' as const,
      };
    });
}

/** Kind of the first primitive the text renders, or null. Order follows UI_SURFACE_PRIMITIVES. */
export function surfaceKindOf(text: string): UiSurfaceKind | null {
  return UI_SURFACE_PRIMITIVES.find((primitive) => primitive.pattern.test(text))?.kind ?? null;
}

export function discoverInPageSurfaces(repoRoot: string): UiSurfaceRow[] {
  const rows: UiSurfaceRow[] = [];
  for (const file of listTsx(repoRoot, 'src')) {
    if (PRIMITIVE_DEFINITION_FILES.has(file)) continue;
    const kind = surfaceKindOf(readFileSync(path.join(repoRoot, file), 'utf8'));
    if (kind) rows.push({ id: `${kind}:${file}`, kind, source: file, status: 'open' });
  }
  return rows;
}

export function discoverUiSurfaces(repoRoot: string): UiSurfaceRow[] {
  return [...discoverRouteSurfaces(repoRoot), ...discoverInPageSurfaces(repoRoot)]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Fresh rows from the code, keeping status and evidence of rows that still exist. */
export function mergeUiCoverageLedger(discovered: UiSurfaceRow[], previous: UiCoverageLedger | null): UiCoverageLedger {
  const kept = new Map((previous?.surfaces ?? []).map((row) => [row.id, row]));
  return {
    $comment:
      'UI coverage ledger (#116 step 6a). Generated by npm run ui:ledger; edit only status and evidence. See docs/standards/ui-design-system.md §12.',
    rubricVersion: UI_RUBRIC_VERSION,
    surfaces: discovered.map((row) => {
      const old = kept.get(row.id);
      return old?.status === 'passed' && old.evidence
        ? { ...row, status: 'passed', evidence: old.evidence }
        : row;
    }),
  };
}

/** What is wrong with one passed row's evidence (empty when the pass is valid). */
export function evidenceProblems(row: UiSurfaceRow): string[] {
  if (row.status !== 'passed') return [];
  const evidence = row.evidence;
  if (!evidence) return ['passed without evidence'];
  const problems: string[] = [];
  if (evidence.rubricVersion !== UI_RUBRIC_VERSION) {
    problems.push(`rubric version ${evidence.rubricVersion} is not the current ${UI_RUBRIC_VERSION}; pass it again`);
  }
  for (const capture of REQUIRED_SCREENSHOTS_BY_RUBRIC[UI_RUBRIC_VERSION] ?? []) {
    const shot = evidence.screenshots?.[capture];
    if (typeof shot !== 'string' || !shot.endsWith('.png')) problems.push(`no ${capture} screenshot`);
  }
  if (evidence.critic !== 'STOP') problems.push('critic verdict is not STOP');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(evidence.date ?? '')) problems.push('no pass date (YYYY-MM-DD)');
  return problems;
}

export type UiCoverageReport = {
  total: number;
  passed: number;
  missing: string[];
  stale: string[];
  invalid: string[];
  byKind: Record<string, { total: number; passed: number }>;
};

export function compareUiCoverage(discovered: UiSurfaceRow[], ledger: UiCoverageLedger): UiCoverageReport {
  const ledgerIds = new Map(ledger.surfaces.map((row) => [row.id, row]));
  const discoveredIds = new Set(discovered.map((row) => row.id));
  const byKind: UiCoverageReport['byKind'] = {};
  let passed = 0;
  const invalid: string[] = [];
  for (const row of ledger.surfaces) {
    const problems = evidenceProblems(row);
    if (problems.length) invalid.push(`${row.id}: ${problems.join('; ')}`);
    const bucket = (byKind[row.kind] ??= { total: 0, passed: 0 });
    bucket.total += 1;
    if (row.status === 'passed' && problems.length === 0) {
      bucket.passed += 1;
      passed += 1;
    }
  }
  return {
    total: ledger.surfaces.length,
    passed,
    missing: discovered.filter((row) => !ledgerIds.has(row.id)).map((row) => row.id),
    stale: ledger.surfaces.filter((row) => !discoveredIds.has(row.id)).map((row) => row.id),
    invalid,
    byKind,
  };
}

/** Surface kinds with no passed row that has both a `dim` and a `dark` capture. */
export function kindsWithoutColorModeSample(ledger: UiCoverageLedger): UiSurfaceKind[] {
  const kinds = new Set(ledger.surfaces.map((row) => row.kind));
  for (const row of ledger.surfaces) {
    const shots = row.evidence?.screenshots;
    if (row.status === 'passed' && shots?.dim?.endsWith('.png') && shots.dark?.endsWith('.png')) kinds.delete(row.kind);
  }
  return [...kinds].sort();
}

export function formatUiCoverageSummary(report: UiCoverageReport): string {
  const kinds = Object.entries(report.byKind)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([kind, counts]) => `${kind} ${counts.passed}/${counts.total}`)
    .join(' · ');
  return `UI coverage: ${report.passed} of ${report.total} surfaces passed (${kinds}).`;
}

export function renderUiCoverageLedger(ledger: UiCoverageLedger): string {
  return `${JSON.stringify(ledger, null, 2)}\n`;
}

export function readUiCoverageLedger(repoRoot: string): UiCoverageLedger | null {
  try {
    return JSON.parse(readFileSync(path.join(repoRoot, UI_COVERAGE_LEDGER_RELATIVE_PATH), 'utf8')) as UiCoverageLedger;
  } catch {
    return null;
  }
}


