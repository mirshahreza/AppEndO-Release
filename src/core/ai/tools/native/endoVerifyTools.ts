import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { NativeToolDefinition } from '../ToolRegistry';
import { resolveJailedSubprocessEnv } from '../subprocessEnvJail';
import { resolveNodePackageBin } from '../nodePackageBin';
import { materializeEndoSandbox, recordEndoVerifyPassed } from './endoSandbox';
import { APPROVAL_REQUIRED_SUMMARY, isApprovedToolCall, type EndoApprovalAsk } from './endoApprovalBroker';
import { currentRunAbortSignal } from '../../agent/runAbort';

const execFileAsync = promisify(execFile);

/**
 * #201 — verification tools. They run in the run's worktree sandbox (HEAD + the run's drafts),
 * never in the live tree, and never run free-form shell: only fixed, allowlisted commands.
 */

export const VERIFY_TYPECHECK_TOOL_NAME = 'verify_typecheck';
export const RUN_COMMAND_TOOL_NAME = 'run_command';

const TYPECHECK_TIMEOUT_MS = 600_000;
const COMMAND_TIMEOUT_MS = 300_000;
const MAX_OUTPUT_CHARS = 12_000;
const MAX_REPORTED_ERRORS = 40;

type ExecResult = { exitCode: number; output: string; timedOut: boolean };

export const runInSandbox = async (cwd: string, file: string, args: string[], timeoutMs: number): Promise<ExecResult> => {
  const env = { ...resolveJailedSubprocessEnv(), NODE_OPTIONS: '--max-old-space-size=6144', CI: '1' };
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 32_000_000,
      encoding: 'utf8',
      windowsHide: true,
      env,
      // #31 — a stopped run kills its verify subprocess.
      signal: currentRunAbortSignal(),
    });
    return { exitCode: 0, output: `${stdout}\n${stderr}`.trim(), timedOut: false };
  } catch (error: unknown) {
    const execError = (error ?? {}) as { stdout?: string; stderr?: string; code?: number | string; killed?: boolean; signal?: string };
    return {
      exitCode: typeof execError.code === 'number' ? execError.code : 1,
      output: `${execError.stdout ?? ''}\n${execError.stderr ?? ''}`.trim() || (error instanceof Error ? error.message : String(error)),
      timedOut: Boolean(execError.killed || execError.signal),
    };
  }
};

const tail = (text: string): string => (text.length > MAX_OUTPUT_CHARS ? `… ${text.slice(-MAX_OUTPUT_CHARS)}` : text);

/** A package CLI to run in the sandbox: `bin` is what the details panel and safety check show. */
type PackageCommand = { packageName: string; bin: string; args: string[] };

const packageCommand = (packageName: string, bin: string, args: string[]): PackageCommand => ({ packageName, bin, args });

const TSC_ERROR_LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;
const TSC_ANY_ERROR_LINE = /error TS\d+:/;

/** tsc errors that belong to the drafted files (the repo has a known baseline elsewhere). */
export const filterTypecheckErrors = (output: string, draftedPaths: string[]) => {
  const drafted = new Set(draftedPaths.map((entry) => entry.replace(/\\/g, '/')));
  return output.split(/\r?\n/).flatMap((line) => {
    const match = TSC_ERROR_LINE.exec(line.trim());
    if (!match) return [];
    const file = match[1]!.replace(/\\/g, '/');
    if (!drafted.has(file)) return [];
    return [{ path: file, line: Number(match[2]), column: Number(match[3]), code: match[4]!, message: match[5]! }];
  });
};

export const executeVerifyTypecheck = async () => {
  const sandbox = await materializeEndoSandbox();
  if (!sandbox) {
    return { ok: false as const, summary: 'No file drafts in this run — nothing to typecheck.', error: 'no_drafts' };
  }
  const tsc = resolveNodePackageBin(sandbox.dir, 'typescript', 'tsc');
  if (!tsc) {
    return { ok: false as const, summary: 'TypeScript is not installed (node_modules/typescript missing).', error: 'missing_tsc' };
  }
  const result = await runInSandbox(sandbox.dir, tsc.file, [...tsc.args, '--noEmit', '-p', 'tsconfig.json'], TYPECHECK_TIMEOUT_MS);
  if (result.timedOut) {
    return { ok: false as const, summary: 'Typecheck timed out.', error: 'typecheck_timeout' };
  }
  // A failed run with no TypeScript diagnostics means tsc itself did not run: never report "clean".
  if (result.exitCode !== 0 && !TSC_ANY_ERROR_LINE.test(result.output)) {
    return {
      ok: false as const,
      summary: `Typecheck could not run (exit ${result.exitCode}): ${tail(result.output).slice(0, 400) || 'no output'}`,
      error: 'typecheck_not_run',
    };
  }
  const errors = filterTypecheckErrors(result.output, sandbox.draftedPaths);
  if (errors.length === 0) {
    recordEndoVerifyPassed(sandbox.revision);
    return {
      ok: true as const,
      summary: `Typecheck clean for ${sandbox.draftedPaths.length} drafted file(s).`,
      data: { draftedPaths: sandbox.draftedPaths, errorCount: 0 },
    };
  }
  return {
    ok: false as const,
    summary: `Typecheck found ${errors.length} error(s) in drafted files — fix them and verify again.`,
    error: 'typecheck_failed',
    data: { draftedPaths: sandbox.draftedPaths, errorCount: errors.length, errors: errors.slice(0, MAX_REPORTED_ERRORS) },
  };
};

/**
 * #201 — fixed allowlist: the only commands EndO can run. No free-form shell, no arguments from
 * the model (drafted paths are the only input), always inside the task worktree, never network,
 * install, git-write or delete commands. A command marked `risky` runs only after the user
 * approves it (#31 — the run stops until the user decides, in the panel or the Inbox).
 */
type AllowedCommand = {
  description: string;
  risky?: boolean;
  build: (dir: string, draftedPaths: string[]) => PackageCommand | { unavailable: string };
};

const ESLINT_CONFIG_FILES = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', 'eslint.config.ts', '.eslintrc', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.json'];

const isLintableDraft = (entry: string): boolean => /\.(tsx?|jsx?|mjs|cjs)$/.test(entry);

const ALLOWED_COMMANDS: Record<string, AllowedCommand> = {
  'lint': {
    description: 'ESLint on the drafted source files (only when the repo has an ESLint config)',
    build: (dir, draftedPaths) => {
      if (!ESLINT_CONFIG_FILES.some((name) => fs.existsSync(path.join(dir, name)))) {
        return { unavailable: 'This repo has no ESLint config, so there is no lint step; use verify_typecheck and run_tests.' };
      }
      const files = draftedPaths.filter(isLintableDraft);
      if (files.length === 0) return { unavailable: 'No drafted source files to lint.' };
      return packageCommand('eslint', 'eslint', ['--no-warn-ignored', ...files]);
    },
  },
  'related-tests': {
    description: 'Vitest on the tests related to the drafted files (vitest related)',
    build: (dir, draftedPaths) => {
      const files = draftedPaths.filter(isLintableDraft);
      if (files.length === 0) return { unavailable: 'No drafted source files to find related tests for.' };
      return packageCommand('vitest', 'vitest', ['related', '--run', '--passWithNoTests', ...files]);
    },
  },
  'english-copy': {
    description: 'English-only production copy check (npm run hygiene:english-copy).',
    // Same script as `npm run hygiene:english-copy`, run without npm (see nodePackageBin).
    build: () => packageCommand('tsx', 'tsx', ['scripts/hygiene-english-copy.ts']),
  },
  'fsd-boundaries': {
    description: 'FSD import boundary test.',
    build: () => packageCommand('vitest', 'vitest', ['run', 'src/shared/lib/__tests__/fsdImportBoundaries.test.ts']),
  },
  // #201 — risky tier: long, resource-heavy runs. Always need the user's approval in the panel.
  'full-tests': {
    description: 'The whole unit test suite in the task worktree (slow; needs the user\'s approval)',
    risky: true,
    build: () => packageCommand('vitest', 'vitest', ['run', '--passWithNoTests']),
  },
  'build': {
    description: 'A production build of the task worktree (slow; needs the user\'s approval)',
    risky: true,
    build: () => packageCommand('vite', 'vite', ['build']),
  },
};

/** #201 — commands that always need the user's approval before they run. */
export const ENDO_RISKY_COMMAND_NAMES = Object.keys(ALLOWED_COMMANDS).filter((key) => ALLOWED_COMMANDS[key]!.risky);

export const ENDO_ALLOWED_COMMAND_NAMES = Object.keys(ALLOWED_COMMANDS);

/** #201 — tokens that must never appear in a command EndO runs. */
const UNSAFE_COMMAND_PATTERNS: RegExp[] = [
  /\bgit\s+(push|commit|reset|checkout|switch|restore|clean|rebase|merge|stash|tag|branch\s+-[dD])\b/i,
  /\b(curl|wget|scp|ssh|ftp|telnet|nc|Invoke-WebRequest|Invoke-RestMethod|Start-BitsTransfer)\b/i,
  /\bnpm(\.cmd)?\s+(install|i|ci|publish|uninstall|update|link|exec)\b/i,
  /\b(npx|pnpm\s+dlx|yarn\s+dlx)\b/i,
  /\b(rm|rmdir|del|erase|Remove-Item|format|mkfs|shutdown|reboot)\b/i,
  /\bnode(\.exe)?\s+(-e|--eval|-p|--print)\b/i,
  /[;&|`$<>]/,
];

export const isEndoCommandLineSafe = (commandLine: string): boolean => (
  !UNSAFE_COMMAND_PATTERNS.some((pattern) => pattern.test(commandLine))
);

const quoteForCheck = (bin: string, args: string[]): string => [bin, ...args].join(' ');

/** The command line an allowlisted command would run (for tests and the details panel). */
export const describeEndoAllowedCommand = (name: string, draftedPaths: string[], dir = process.cwd()): string | null => {
  const command = ALLOWED_COMMANDS[name];
  if (!command) return null;
  const built = command.build(dir, draftedPaths);
  if ('unavailable' in built) return quoteForCheck(name, []);
  return quoteForCheck(built.bin, built.args);
};

export const executeRunCommand = async (args: Record<string, unknown>) => {
  const name = typeof args.command === 'string' ? args.command.trim() : '';
  const command = ALLOWED_COMMANDS[name];
  if (!command) {
    return {
      ok: false as const,
      summary: `Command "${name}" is not allowed. Allowed: ${ENDO_ALLOWED_COMMAND_NAMES.join(', ')}.`,
      error: 'command_not_allowed',
    };
  }
  const sandbox = await materializeEndoSandbox();
  if (!sandbox) {
    return { ok: false as const, summary: 'No file drafts in this run — run_command only checks drafts in the sandbox.', error: 'no_drafts' };
  }
  const built = command.build(sandbox.dir, sandbox.draftedPaths);
  if ('unavailable' in built) {
    return { ok: false as const, summary: built.unavailable, error: 'command_unavailable', data: { command: name } };
  }
  const commandLine = quoteForCheck(built.bin, built.args);
  if (!isEndoCommandLineSafe(commandLine)) {
    return { ok: false as const, summary: `"${name}" was refused by the command safety check.`, error: 'command_unsafe' };
  }
  // #201 — the model cannot approve its own risky command: it runs only as a call the user
  // approved (#31 — the run stops for the decision; see `endoRunCommandApproval`).
  if (command.risky && !isApprovedToolCall()) {
    return {
      ok: false as const,
      summary: `"${name}": ${APPROVAL_REQUIRED_SUMMARY}`,
      error: 'approval_required',
      data: { command: name },
    };
  }
  const resolved = resolveNodePackageBin(sandbox.dir, built.packageName, built.bin);
  if (!resolved) {
    return { ok: false as const, summary: `${built.bin} is not installed in the sandbox.`, error: 'command_unavailable', data: { command: name } };
  }
  const result = await runInSandbox(sandbox.dir, resolved.file, [...resolved.args, ...built.args], COMMAND_TIMEOUT_MS);
  const data = { command: name, commandLine, branch: sandbox.branch, exitCode: result.exitCode, output: tail(result.output) };
  return result.exitCode === 0
    ? { ok: true as const, summary: `${name} passed.`, data }
    : { ok: false as const, summary: `${name} failed (exit ${result.exitCode}).`, error: result.timedOut ? 'command_timeout' : 'command_failed', data };
};

export const verifyTypecheckTool: NativeToolDefinition = {
  name: VERIFY_TYPECHECK_TOOL_NAME,
  description: 'Typechecks your pending file drafts in an isolated git worktree sandbox (HEAD + drafts; the live tree is untouched). Reports TypeScript errors in the drafted files. Run after editing and before finishing; fix every error and run it again.',
  group: 'standards',
  parameters: { type: 'object', properties: {} },
  execute: async () => executeVerifyTypecheck(),
};

/** #31 — a risky command asks the user before it runs. */
export const endoRunCommandApproval = async (args: Record<string, unknown>): Promise<EndoApprovalAsk | null> => {
  const name = typeof args.command === 'string' ? args.command.trim() : '';
  const command = ALLOWED_COMMANDS[name];
  return command?.risky ? { kind: 'command', subject: name, detail: command.description } : null;
};

export const runCommandTool: NativeToolDefinition = {
  name: RUN_COMMAND_TOOL_NAME,
  description: `Runs one allowlisted check on your drafts in the task worktree (its own endo/task-* branch). No free-form shell, no arguments, no network, install, git-write or delete commands. Allowed: ${ENDO_ALLOWED_COMMAND_NAMES.map((key) => `${key} (${ALLOWED_COMMANDS[key]!.description})`).join('; ')}.`,
  group: 'standards',
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string', description: `One of: ${ENDO_ALLOWED_COMMAND_NAMES.join(', ')}` },
    },
    required: ['command'],
  },
  execute: async (args) => executeRunCommand(args),
  approval: endoRunCommandApproval,
};
