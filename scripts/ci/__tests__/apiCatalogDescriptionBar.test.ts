import { beforeAll, describe, expect, it } from 'vitest';
import {
  computeDescriptionBarProblems,
  readOutputGaps,
  readReadOutputBaseline,
  type DescriptionBarProblem,
} from '../apiCatalogDescriptionBar';

/**
 * #31 Phase 2 — one guard: every operation in the catalog meets the six-point description bar.
 * The bar's own unit tests: src/server/services/api-catalog/__tests__/descriptionBar.test.ts.
 */

let problems: DescriptionBarProblem[];
const baseline = new Set(readReadOutputBaseline());

beforeAll(async () => {
  problems = await computeDescriptionBarProblems();
});

const excused = (problem: DescriptionBarProblem) => (
  problem.problem === 'read operation describes no output fields' && baseline.has(problem.operationId)
);

describe('API catalog description bar (#31 Phase 2)', () => {
  it('every operation meets the bar (read outputs: only the baseline is excused)', () => {
    expect(problems.filter((problem) => !excused(problem)).map((problem) => `${problem.operationId} [${problem.point}] ${problem.problem}`)).toEqual([]);
  });

  it('the read-output baseline only lists operations that still lack it (npx tsx scripts/ci/apiCatalogDescriptionBar.ts --write)', () => {
    const gaps = new Set(readOutputGaps(problems));
    expect([...baseline].filter((operationId) => !gaps.has(operationId))).toEqual([]);
  });
});
