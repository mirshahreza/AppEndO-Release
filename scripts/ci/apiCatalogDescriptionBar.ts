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
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { operationRegistry, type OperationDefinition } from '../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../src/server/services/api-catalog/builtInOperations';
import { OPERATION_RISKS } from '../../src/shared/api/contracts/api-catalog/types';
import usBundle from '../../src/core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../src/core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../src/core/system-extensions/culture-packs/iq/bundle';
import { mergeRepoProductCultureOverlays } from '../../src/core/culture/cultureTranslationLayers';
import { getRepoProductCultureOverlays } from '../../src/core/culture/repoProductCultureOverlays';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const READ_OUTPUT_BASELINE = path.join(REPO_ROOT, 'scripts', 'ci', 'api-catalog-read-output-baseline.txt');

export type DescriptionBarPoint = 'summary' | 'purpose' | 'input' | 'texts' | 'output' | 'risk';

export type DescriptionBarProblem = { operationId: string; point: DescriptionBarPoint; problem: string };

type CultureBundles = Record<'us' | 'ir' | 'iq', Record<string, string>>;

/** Base culture packs plus the repo product overlays (product operation texts live in the overlay). */
export const operationCultureBundles = (): CultureBundles => {
  const overlays = getRepoProductCultureOverlays();
  const merged = (cultureId: string, bundle: unknown) => mergeRepoProductCultureOverlays(cultureId, bundle as Record<string, string>, overlays);
  return { us: merged('us', usBundle), ir: merged('ir', irBundle), iq: merged('iq', iqBundle) };
};

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
const SENTENCE_END = /[.!?](\s|$)/g;

const exampleLines = (text: string | undefined): string[] => (text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

/** Every way one operation falls short of the bar. */
export const checkDescriptionBar = (operation: OperationDefinition, bundles: CultureBundles): DescriptionBarProblem[] => {
  const problems: DescriptionBarProblem[] = [];
  const add = (point: DescriptionBarPoint, problem: string) => problems.push({ operationId: operation.id, point, problem });
  const english = (point: DescriptionBarPoint, label: string, text: string) => {
    if (ARABIC_SCRIPT.test(text)) add(point, `${label} is not English`);
  };

  const summary = operation.summary?.trim() ?? '';
  if (!summary) add('summary', 'no summary');
  else if ((summary.match(SENTENCE_END) ?? []).length > 1) add('summary', 'summary is more than one sentence');
  english('summary', 'summary', summary);

  const purpose = operation.purpose?.trim() ?? '';
  if (!purpose) add('purpose', 'no purpose');
  english('purpose', 'purpose', purpose);

  for (const [name, property] of Object.entries(operation.input.properties)) {
    if (!property.description?.trim()) add('input', `input "${name}" has no description`);
    else english('input', `input "${name}"`, property.description);
  }

  for (const [culture, bundle] of Object.entries(bundles)) {
    if (!bundle[operation.titleKey]?.trim()) add('texts', `${operation.titleKey} missing in ${culture}`);
    if (!bundle[operation.examplesKey]?.trim()) add('texts', `${operation.examplesKey} missing in ${culture}`);
  }
  if (exampleLines(bundles.ir[operation.examplesKey]).length < 2) add('texts', 'fewer than two Persian examples');

  for (const field of operation.output?.fields ?? []) {
    if (!field.description?.trim()) add('output', `output "${field.name}" has no description`);
    else english('output', `output "${field.name}"`, field.description);
  }
  if (operation.risk === 'read' && !operation.output?.fields?.length) add('output', 'read operation describes no output fields');

  if (!(OPERATION_RISKS as readonly string[]).includes(operation.risk)) add('risk', `unknown risk "${operation.risk}"`);
  if (operation.risk === 'read' && (operation.routes.some((route) => route.method !== 'GET') || operation.tags?.includes('destructive'))) {
    add('risk', 'a change is marked "read"');
  }
  return problems;
};

export async function computeDescriptionBarProblems(): Promise<DescriptionBarProblem[]> {
  await awaitBuiltInOperationsRegistered();
  const bundles = operationCultureBundles();
  return operationRegistry.list().flatMap((operation) => checkDescriptionBar(operation, bundles));
}

/** Read operations whose only shortfall the baseline may excuse: no output fields described. */
export const readOutputGaps = (problems: readonly DescriptionBarProblem[]): string[] => [...new Set(problems
  .filter((problem) => problem.problem === 'read operation describes no output fields')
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
