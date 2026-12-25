import fs from 'node:fs';
import path from 'node:path';
import type { NativeToolDefinition } from '../ToolRegistry';
import { getRepoRoot } from '../pathAllowlist';
import { resolveNodePackageBin } from '../nodePackageBin';
import { resolveEndoWriteTarget } from '../endoWriteScope';
import { materializeEndoSandbox, recordEndoVerifyPassed } from './endoSandbox';
import { restrictedVitestArgs, runSandboxProcess } from './sandboxProcess';

export const RUN_TESTS_TOOL_NAME = 'run_tests';
const RUN_TESTS_TIMEOUT_MS = 300_000;
const RUN_TESTS_MAX_OUTPUT_BYTES = 256_000;

// #201 — package/product tests live outside src/ too.
const TEST_FILE_PATTERN = /^(src|scripts|packages|tools|tests)\/.*\.test\.tsx?$/;

/**
 * Why a Vitest run is not the check for drafts that are not test files: the model kept calling
 * run_tests with test files it invented or with a server function's own source (MQA-5 WF-4).
 */
const NOT_A_VITEST_TARGET_HINT = 'Server functions and Component Designer layouts are checked by proposal validation and post-apply verification, not by Vitest: skip run_tests for them.';

const truncateTestOutput = (output: string): { text: string; truncated: boolean } => {
  if (Buffer.byteLength(output, 'utf8') <= RUN_TESTS_MAX_OUTPUT_BYTES) {
    return { text: output, truncated: false };
  }

  let truncated = output;
  while (truncated.length > 0 && Buffer.byteLength(truncated, 'utf8') > RUN_TESTS_MAX_OUTPUT_BYTES) {
    truncated = truncated.slice(0, Math.floor(truncated.length * 0.9));
  }

  return { text: `${truncated}\n… [output truncated]`, truncated: true };
};

const validateTestFilePath = (filePath: string): string | null => {
  const normalized = filePath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.includes('..') || !TEST_FILE_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
};

const NODE_ACCESS_DENIED = /ERR_ACCESS_DENIED|Access to this API has been restricted/;

/** A test of the platform's own code, which the assistant cannot draft; anything else may be, or load, a draft. */
const isPlatformTest = (file: string): boolean => {
  const target = resolveEndoWriteTarget(file);
  return target.ok === false && target.reason === 'core';
};

/**
 * The test files of the `test:critical` script (`vitest run <files…>`), so the suite runs through
 * the same Vitest entry point as a subset instead of through npm (see nodePackageBin).
 */
export const readCriticalSuiteTestFiles = (repoRoot: string): string[] | null => {
  try {
    const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    const parts = (packageJson.scripts?.['test:critical'] ?? '').trim().split(/\s+/);
    if (parts[0] !== 'vitest' || parts[1] !== 'run') return null;
    const files = parts.slice(2);
    return files.length > 0 && files.every((file) => validateTestFilePath(file) !== null) ? files : null;
  } catch {
    return null;
  }
};

const parseTestFiles = (input: unknown): { ok: true; files: string[] } | { ok: false; error: string } => {
  let raw = input;
  if (raw === undefined) {
    return { ok: true, files: [] };
  }
  if (typeof raw === 'string') {
    const text = raw;
    try {
      raw = JSON.parse(text) as unknown;
    } catch {
      raw = text.split(',').map((entry) => entry.trim()).filter(Boolean);
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'testFiles must be a non-empty array when provided.' };
  }

  const files: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') {
      return { ok: false, error: 'Each testFiles entry must be a string path.' };
    }
    const validated = validateTestFilePath(entry);
    if (!validated) {
      return {
        ok: false,
        error: `Invalid test file path "${entry}". Use src|scripts|packages|tools|tests/**/*.test.ts(x). ${NOT_A_VITEST_TARGET_HINT}`,
      };
    }
    files.push(validated);
  }

  return { ok: true, files: [...new Set(files)] };
};

export const executeRunTests = async (args: Record<string, unknown>) => {
  const suite = typeof args.suite === 'string' ? args.suite.trim().toLowerCase() : 'critical';
  if (suite !== 'critical') {
    return {
      ok: false as const,
      summary: `Unsupported suite "${suite}". Only "critical" is available in v1.`,
      error: 'unsupported_suite',
    };
  }

  const parsedFiles = parseTestFiles(args.testFiles);
  if (!parsedFiles.ok) {
    return {
      ok: false as const,
      summary: parsedFiles.error,
      error: 'invalid_test_files',
    };
  }

  // #201 — with pending file drafts, tests run in the run's sandbox worktree (HEAD + drafts).
  const sandbox = await materializeEndoSandbox();
  const repoRoot = sandbox?.dir ?? getRepoRoot();
  const packageJsonPath = path.join(repoRoot, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return {
      ok: false as const,
      summary: 'Workspace package.json was not found.',
      error: 'missing_package_json',
    };
  }

  const missingFiles = parsedFiles.files.filter((file) => !fs.existsSync(path.join(repoRoot, file)));
  if (missingFiles.length > 0) {
    return {
      ok: false as const,
      summary: `These test files do not exist: ${missingFiles.join(', ')}. Run only test files that exist (find them with search_codebase), or draft the test file first. ${NOT_A_VITEST_TARGET_HINT}`,
      error: 'test_files_not_found',
      data: { suite, missingFiles },
    };
  }

  const vitest = resolveNodePackageBin(repoRoot, 'vitest');
  if (!vitest) {
    return {
      ok: false as const,
      summary: 'Vitest binary was not found. Install dependencies before running tests.',
      error: 'missing_vitest',
    };
  }

  const criticalFiles = parsedFiles.files.length > 0 ? null : readCriticalSuiteTestFiles(repoRoot);
  if (parsedFiles.files.length === 0 && !criticalFiles) {
    return {
      ok: false as const,
      summary: 'The test:critical script is not a plain "vitest run <files>" command, so it cannot run here.',
      error: 'unsupported_suite_script',
    };
  }
  const files = parsedFiles.files.length > 0 ? parsedFiles.files : criticalFiles!;
  const subset = parsedFiles.files.length > 0 ? parsedFiles.files : undefined;
  const restricted = !files.every(isPlatformTest);
  const result = await runSandboxProcess({
    cwd: repoRoot,
    file: vitest.file,
    args: (home) => [...vitest.args, 'run', ...(restricted ? restrictedVitestArgs(repoRoot, home) : []), ...files],
    timeoutMs: RUN_TESTS_TIMEOUT_MS,
  });

  const stdout = truncateTestOutput(result.stdout);
  const stderr = truncateTestOutput(result.stderr);
  const output = [stdout.text, stderr.text].filter(Boolean).join('\n').trim();
  if (result.startError && !output) {
    return {
      ok: false as const,
      summary: `Vitest could not start (${result.startError}). This is an environment problem, not a test failure.`,
      error: 'execution_failed',
    };
  }
  const data = {
    suite,
    testFiles: subset,
    exitCode: result.exitCode,
    sandbox: Boolean(sandbox),
    output: output || '(no output)',
    truncated: stdout.truncated || stderr.truncated,
  };
  if (result.timedOut) {
    return { ok: false as const, summary: 'Test run timed out or was interrupted.', error: 'test_timeout', data };
  }
  const name = subset ? 'Vitest subset' : 'test:critical';
  if (result.exitCode !== 0) {
    const denied = restricted && NODE_ACCESS_DENIED.test(output)
      ? ' Something was refused by the sandbox: these tests may read the repository and write to the temp folder (os.tmpdir()) only, and start no process or worker.'
      : '';
    return { ok: false as const, summary: `${name} failed (exit ${result.exitCode}).${denied}`, error: 'tests_failed', data };
  }
  if (sandbox) recordEndoVerifyPassed(sandbox.revision);
  return {
    ok: true as const,
    summary: subset
      ? `Vitest subset passed (${subset.length} file${subset.length === 1 ? '' : 's'}).`
      : `test:critical passed${sandbox ? ' in the draft sandbox' : ''}.`,
    data,
  };
};

export const runTestsTool: NativeToolDefinition = {
  name: RUN_TESTS_TOOL_NAME,
  description: 'Runs Vitest on your pending drafts in an isolated worktree sandbox (or HEAD when there are no drafts). Pass testFiles (src|scripts|packages|tools|tests/**/*.test.ts) to run the tests related to your change; default suite is test:critical. Only pass test files that exist (or that you drafted); a missing file is rejected. Server functions and Designer layouts are checked by proposal validation and post-apply verification, not by run_tests. Fix failures and run again before finishing.',
  group: 'standards',
  parameters: {
    type: 'object',
    properties: {
      suite: {
        type: 'string',
        description: 'Test suite name. v1 supports "critical" only (default).',
      },
      testFiles: {
        type: 'string',
        description: 'Optional JSON array of vitest file paths (e.g. ["src/features/dashboard/__tests__/x.test.ts"]).',
      },
    },
  },
  execute: async (args) => executeRunTests(args),
};
