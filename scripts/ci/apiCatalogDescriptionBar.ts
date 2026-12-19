/**
 * #31 Phase 2 — the six-point description bar (docs/standards/ai-mcp.md §API descriptions for chat
 * matching), checked on every operation in the catalog:
 *
 *   1. summary: one English sentence
 *   2. purpose: English
 *   3. every input field described
 *   4. title and example prompts in en, fa and ar; at least two Persian examples
 *   5. output fields described for read operations
 *   6. a risk level, and a change is never "read"
 *
 *   npx tsx scripts/ci/apiCatalogDescriptionBar.ts            print the problems
 *   npx tsx scripts/ci/apiCatalogDescriptionBar.ts --write    rewrite the read-output baseline
 *
 * Point 5 has a baseline of read operations that do not describe their output yet; it only shrinks.
 * The check itself lives in src/server/services/api-catalog/descriptionBar.ts (the builders use it too).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { operationRegistry } from '../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../src/server/services/api-catalog/builtInOperations';
import {
  checkDescriptionBar,
  operationTextsByCulture,
  READ_OUTPUT_MISSING,
  type DescriptionBarProblem,
} from '../../src/server/services/api-catalog/descriptionBar';
import usBundle from '../../src/core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../src/core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../src/core/system-extensions/culture-packs/iq/bundle';
import { mergeRepoProductCultureOverlays } from '../../src/core/culture/cultureTranslationLayers';
import { getRepoProductCultureOverlays } from '../../src/core/culture/repoProductCultureOverlays';

export type { DescriptionBarProblem };

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const READ_OUTPUT_BASELINE = path.join(REPO_ROOT, 'scripts', 'ci', 'api-catalog-read-output-baseline.txt');

type CultureBundles = Record<'us' | 'ir' | 'iq', Record<string, string>>;

/** Base culture packs plus the repo product overlays (product operation texts live in the overlay). */
export const operationCultureBundles = (): CultureBundles => {
  const overlays = getRepoProductCultureOverlays();
  const merged = (cultureId: string, bundle: unknown) => mergeRepoProductCultureOverlays(cultureId, bundle as Record<string, string>, overlays);
  return { us: merged('us', usBundle), ir: merged('ir', irBundle), iq: merged('iq', iqBundle) };
};

export async function computeDescriptionBarProblems(): Promise<DescriptionBarProblem[]> {
  await awaitBuiltInOperationsRegistered();
  const bundles = operationCultureBundles();
  return operationRegistry.list().flatMap((operation) => checkDescriptionBar(
    operation,
    operationTextsByCulture(operation, (key, cultureId) => bundles[cultureId][key]),
  ));
}

/** Read operations whose only shortfall the baseline may excuse: no output fields described. */
export const readOutputGaps = (problems: readonly DescriptionBarProblem[]): string[] => [...new Set(problems
  .filter((problem) => problem.problem === READ_OUTPUT_MISSING)
  .map((problem) => problem.operationId))].sort();

export const readReadOutputBaseline = (): string[] => (
  fs.existsSync(READ_OUTPUT_BASELINE)
    ? fs.readFileSync(READ_OUTPUT_BASELINE, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
    : []
);

export const renderReadOutputBaseline = (operationIds: readonly string[]): string => [
  '# #31 — read operations that do not describe their output fields yet (scripts/ci/apiCatalogDescriptionBar.ts --write).',
  '# Only shrinks: describe the output next to the operation, then remove its line. New read operations describe it.',
  ...[...operationIds].sort(),
  '',
].join('\n');

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const problems = await computeDescriptionBarProblems();
  if (process.argv.includes('--write')) {
    const gaps = readOutputGaps(problems);
    fs.writeFileSync(READ_OUTPUT_BASELINE, renderReadOutputBaseline(gaps));
    console.log(`Wrote ${path.relative(REPO_ROOT, READ_OUTPUT_BASELINE)} (${gaps.length} operations).`);
  } else {
    for (const problem of problems) console.log(`${problem.operationId} [${problem.point}] ${problem.problem}`);
    console.log(`${problems.length} problems.`);
  }
  process.exit(0);
}
