import { resolveEndoWriteTarget } from '../../endoWriteScope';
import { runGit, type RunGitFailure, type RunGitSuccess } from './gitRunner';

/**
 * #201 hard rule — EndO's git access must never change platform core files.
 *
 * Every git command EndO runs (read tools and confirmed git operations) goes through
 * `runEndoGit`, which refuses anything that can rewrite the working tree or the index outside
 * the writable package areas:
 * - read-only commands are allowed;
 * - `add` only with explicit paths that are all writable (no `-A`, `.`, `-u`, pathspec magic);
 * - `commit` only with a message (the caller verifies the staged set first);
 * - `branch` only to create/delete a ref — never `checkout`/`switch`;
 * - `reset --mixed <hash>` (index only, used by rollback) is allowed; every other reset is refused;
 * - checkout, switch, restore, stash, clean, rm, mv, apply, merge, rebase, pull, ... are refused.
 */

const READ_ONLY_SUBCOMMANDS = new Set([
  'status', 'diff', 'log', 'show', 'blame', 'rev-parse', 'show-ref', 'ls-files', 'for-each-ref', 'merge-base',
]);

export type EndoGitCheck = { ok: true } | { ok: false; error: string };

const refuse = (error: string): EndoGitCheck => ({ ok: false, error });

const pathsAfterDoubleDash = (args: readonly string[]): string[] | null => {
  const index = args.indexOf('--');
  return index === -1 ? null : args.slice(index + 1);
};

export const checkEndoGitArgs = (args: readonly string[]): EndoGitCheck => {
  const [subcommand, ...rest] = args;
  if (!subcommand || subcommand.startsWith('-')) {
    return refuse('EndO git: a subcommand is required (global options are not allowed).');
  }
  if (READ_ONLY_SUBCOMMANDS.has(subcommand)) {
    if (rest.some((arg) => arg === '--output' || arg.startsWith('--output='))) {
      return refuse('EndO git: --output is not allowed.');
    }
    return { ok: true };
  }

  switch (subcommand) {
    case 'add': {
      const paths = pathsAfterDoubleDash(rest);
      if (!paths || paths.length === 0 || rest.indexOf('--') !== 0) {
        return refuse('EndO git add needs explicit paths after "--" (no -A, -u or ".").');
      }
      for (const entry of paths) {
        if (entry.startsWith(':') || /[*?[\]]/.test(entry)) {
          return refuse(`EndO git add: pathspec "${entry}" is not allowed.`);
        }
        const target = resolveEndoWriteTarget(entry);
        if (target.ok === false) return refuse(`EndO git add: ${target.error}`);
      }
      return { ok: true };
    }
    case 'commit': {
      const allowed = rest.length === 2 && rest[0] === '-m' && Boolean(rest[1]?.trim());
      return allowed ? { ok: true } : refuse('EndO git commit only accepts -m <message>.');
    }
    case 'branch': {
      const flags = rest.filter((arg) => arg.startsWith('-'));
      if (flags.some((flag) => flag !== '-d')) {
        return refuse('EndO git branch: only create or "-d" delete is allowed.');
      }
      return { ok: true };
    }
    case 'reset': {
      const allowed = rest.length === 2 && rest[0] === '--mixed' && /^[0-9a-f]{7,64}$/i.test(rest[1] ?? '');
      return allowed ? { ok: true } : refuse('EndO git reset: only "--mixed <commit>" (index only) is allowed.');
    }
    default:
      return refuse(`EndO git "${subcommand}" is not allowed — it can change platform core files.`);
  }
};

/** The only way EndO runs git. */
export const runEndoGit = async (args: readonly string[]): Promise<RunGitSuccess | RunGitFailure> => {
  const check = checkEndoGitArgs(args);
  if (check.ok === false) {
    return { ok: false, error: 'platform_core_write_denied', summary: check.error };
  }
  return runGit(args);
};

/** Staged files outside the writable areas (empty when the index is safe to commit). */
export const findStagedPlatformCorePaths = async (): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> => {
  const result = await runEndoGit(['diff', '--cached', '--name-only']);
  if (!result.ok) return { ok: false, error: result.summary };
  const staged = result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return { ok: true, paths: staged.filter((entry) => !resolveEndoWriteTarget(entry).ok) };
};

/** Validation used by the git draft tools and the proposal validator. */
export const checkEndoGitOperation = (operation: {
  operation?: string;
  stageAll?: boolean;
  paths?: string[];
  checkout?: boolean;
}): EndoGitCheck => {
  switch (operation.operation) {
    case 'commit': {
      if (operation.stageAll) return refuse('EndO git commit cannot stage all changes; list the package paths.');
      if (!operation.paths?.length) return refuse('EndO git commit needs explicit package paths to stage.');
      for (const entry of operation.paths) {
        const target = resolveEndoWriteTarget(entry);
        if (target.ok === false) return refuse(`EndO git commit: ${target.error}`);
      }
      return { ok: true };
    }
    case 'checkout':
      return refuse('EndO cannot check out another ref — it rewrites platform core files.');
    case 'branch':
      return operation.checkout === false
        ? { ok: true }
        : refuse('EndO can create a branch but not check it out (checkout rewrites platform core files).');
    default:
      return refuse(`EndO git operation "${String(operation.operation)}" is not allowed.`);
  }
};
