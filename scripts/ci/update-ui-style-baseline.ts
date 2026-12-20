/**
 * Lowers scripts/ci/ui-style-baseline.txt to the current drift counts (#116 step 4).
 * Never raises a count: new drift must be fixed, not baselined.
 * `--init` writes the baseline from scratch (first run only).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  compareUiStyleDrift,
  countUiStyleDrift,
  parseUiStyleBaseline,
  renderUiStyleBaseline,
  UI_STYLE_BASELINE_RELATIVE_PATH,
} from './uiStyleGuards';

const repoRoot = process.cwd();
const baselinePath = path.join(repoRoot, UI_STYLE_BASELINE_RELATIVE_PATH);
const current = countUiStyleDrift(repoRoot);

if (process.argv.includes('--init') || !existsSync(baselinePath)) {
  writeFileSync(baselinePath, renderUiStyleBaseline(current));
  console.log(`Wrote ${UI_STYLE_BASELINE_RELATIVE_PATH} (${current.size} file/pattern pairs).`);
  process.exit(0);
}

const baseline = parseUiStyleBaseline(readFileSync(baselinePath, 'utf8'));
const report = compareUiStyleDrift(current, baseline);
if (report.added.length > 0) {
  console.error('New UI style drift (fix it; the baseline is never raised):');
  for (const line of report.added) {
    console.error(`  ${line}`);
  }
  process.exit(1);
}

writeFileSync(baselinePath, renderUiStyleBaseline(current));
console.log(`Lowered ${report.lowered.length} entries in ${UI_STYLE_BASELINE_RELATIVE_PATH}.`);
for (const [id, total] of Object.entries(report.totals)) {
  console.log(`  ${id}: ${total.baseline} -> ${total.current}`);
}
