import { beforeAll, describe, expect, it } from 'vitest';
import {
  checkDescriptionBar,
  computeDescriptionBarProblems,
  readOutputGaps,
  readReadOutputBaseline,
  type DescriptionBarProblem,
} from '../apiCatalogDescriptionBar';
import type { OperationDefinition } from '../../../src/server/services/api-catalog/operationRegistry';

/** #31 Phase 2 — one guard: every operation in the catalog meets the six-point description bar. */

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

describe('checkDescriptionBar', () => {
  const bundles = {
    us: { 't': 'Title', 'e': 'one\ntwo' },
    ir: { 't': 'عنوان', 'e': 'یک\nدو' },
    iq: { 't': 'عنوان', 'e': 'واحد\nاثنان' },
  };
  const operation = (patch: Partial<OperationDefinition>): OperationDefinition => ({
    id: 'core.sample.get',
    routes: [{ method: 'GET', path: '/api/sample' }],
    summary: 'Reads a sample.',
    purpose: 'Look at one sample.',
    titleKey: 't',
    examplesKey: 'e',
    input: { type: 'object', properties: { id: { type: 'integer', description: 'The sample id.' } } },
    output: { fields: [{ name: 'name', description: 'The sample name.' }] },
    risk: 'read',
    ...patch,
  } as OperationDefinition);
  const points = (patch: Partial<OperationDefinition>, culture = bundles) => checkDescriptionBar(operation(patch), culture).map((problem) => problem.problem);

  it('passes a fully described operation', () => {
    expect(points({})).toEqual([]);
  });

  it('flags each point', () => {
    expect(points({ summary: 'Reads a sample. Then more.' })).toEqual(['summary is more than one sentence']);
    expect(points({ purpose: '' })).toEqual(['no purpose']);
    expect(points({ purpose: 'برای نمونه' })).toEqual(['purpose is not English']);
    expect(points({ input: { type: 'object', properties: { id: { type: 'integer' } } } } as Partial<OperationDefinition>)).toEqual(['input "id" has no description']);
    expect(points({}, { ...bundles, ir: { 't': 'عنوان', 'e': 'یک' } })).toEqual(['fewer than two Persian examples']);
    expect(points({}, { ...bundles, iq: { 'e': 'واحد\nاثنان' } })).toEqual(['t missing in iq']);
    expect(points({ output: undefined })).toEqual(['read operation describes no output fields']);
    expect(points({ routes: [{ method: 'POST', path: '/api/sample' }] })).toEqual(['a change is marked "read"']);
    expect(points({ risk: 'unknown' as OperationDefinition['risk'] })).toEqual(['unknown risk "unknown"']);
  });
});
