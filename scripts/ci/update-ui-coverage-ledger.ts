#!/usr/bin/env tsx
/**
 * Refreshes scripts/ci/ui-coverage-ledger.json from the code (#116 step 6a): adds new surfaces,
 * drops removed ones, keeps status and evidence, and prints "N of M surfaces passed".
 *
 * Usage: npm run ui:ledger            (write)
 *        npm run ui:ledger -- --check (report only; exit 1 when the ledger is out of date)
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  UI_COVERAGE_LEDGER_RELATIVE_PATH,
  compareUiCoverage,
  discoverUiSurfaces,
  formatUiCoverageSummary,
  mergeUiCoverageLedger,
  readUiCoverageLedger,
  renderUiCoverageLedger,
} from './uiCoverageLedger';

const repoRoot = process.cwd();
const discovered = discoverUiSurfaces(repoRoot);
const previous = readUiCoverageLedger(repoRoot);

if (process.argv.includes('--check')) {
  const report = compareUiCoverage(discovered, previous ?? { $comment: '', rubricVersion: 0, surfaces: [] });
  console.log(formatUiCoverageSummary(report));
  for (const id of report.missing) console.log(`  missing: ${id}`);
  for (const id of report.stale) console.log(`  stale:   ${id}`);
  for (const line of report.invalid) console.log(`  invalid: ${line}`);
  process.exit(report.missing.length || report.stale.length || report.invalid.length ? 1 : 0);
}

const next = mergeUiCoverageLedger(discovered, previous);
writeFileSync(path.join(repoRoot, UI_COVERAGE_LEDGER_RELATIVE_PATH), renderUiCoverageLedger(next));
const report = compareUiCoverage(discovered, next);
const before = new Set((previous?.surfaces ?? []).map((row) => row.id));
const after = new Set(next.surfaces.map((row) => row.id));
console.log(`Wrote ${UI_COVERAGE_LEDGER_RELATIVE_PATH}: +${[...after].filter((id) => !before.has(id)).length} / -${[...before].filter((id) => !after.has(id)).length} rows.`);
console.log(formatUiCoverageSummary(report));
for (const line of report.invalid) console.log(`  invalid: ${line}`);
