import { describe, expect, it } from 'vitest';

import { tscRunProblem } from '../check-tsc-ran.mjs';

const errorLine = "src/a.ts(1,1): error TS2322: Type 'x' is not assignable to type 'y'.";

describe('tscRunProblem', () => {
  it('accepts a clean run', () => {
    expect(tscRunProblem(0, '')).toBeNull();
  });

  it('accepts a run that reports errors (exit 1 or 2)', () => {
    expect(tscRunProblem(1, errorLine)).toBeNull();
    expect(tscRunProblem(2, `${errorLine}\n${errorLine}`)).toBeNull();
  });

  it('rejects tsc that could not start (exit 127)', () => {
    expect(tscRunProblem(127, 'sh: 1: tsc: not found\n')).toMatch(/code 127/);
  });

  it('rejects other unexpected exit codes', () => {
    expect(tscRunProblem(3, '')).toMatch(/code 3/);
    expect(tscRunProblem(134, errorLine)).toMatch(/code 134/);
  });

  it('rejects a failing exit with no error lines', () => {
    expect(tscRunProblem(1, 'npm ERR! missing script: lint\n')).toMatch(/no "error TS" lines/);
  });

  it('rejects a non-numeric exit code', () => {
    expect(tscRunProblem('abc', '')).toMatch(/not a number/);
  });
});
