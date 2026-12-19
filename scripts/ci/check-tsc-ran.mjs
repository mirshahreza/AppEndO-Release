#!/usr/bin/env node
// Fails when tsc did not actually run, so the error-count baseline cannot pass on empty output.
//
// tsc exits 0 when it finds no errors and 1 or 2 when it reports errors. Any other exit code
// (127 = command not found, 3+ = crash or bad arguments) means it never checked the code: its
// output has no "error TS" lines, the count is 0 and the baseline check would wrongly pass.
// A non-zero exit with no "error TS" line at all is the same problem (npm or node failed first).
//
// Usage: node scripts/ci/check-tsc-ran.mjs <tsc-exit-code> <tsc-output-file>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TSC_ERROR_LINE = /error TS\d+/;

/** Returns null when tsc ran, otherwise the reason it did not. */
export function tscRunProblem(exitCode, output) {
  if (!Number.isInteger(exitCode)) return `tsc exit code is not a number (${exitCode})`;
  if (![0, 1, 2].includes(exitCode)) return `tsc exited with code ${exitCode}, so it did not check the code`;
  if (exitCode !== 0 && !TSC_ERROR_LINE.test(output)) {
    return `tsc exited with code ${exitCode} but reported no "error TS" lines`;
  }
  return null;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [codeArg, file] = process.argv.slice(2);
  if (codeArg === undefined || !file) {
    console.error('Usage: node scripts/ci/check-tsc-ran.mjs <tsc-exit-code> <tsc-output-file>');
    process.exit(2);
  }
  const output = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const problem = tscRunProblem(/^\d+$/.test(codeArg) ? Number(codeArg) : codeArg, output);
  if (problem) {
    console.error(`${problem}. Last lines of its output:`);
    for (const line of output.trimEnd().split('\n').slice(-20)) console.error(`  ${line}`);
    process.exit(1);
  }
}
