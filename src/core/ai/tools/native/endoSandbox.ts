import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getRepoRoot } from '../pathAllowlist';
import { resolveEndoWriteTarget } from '../endoWriteScope';
import { resolveJailedSubprocessEnv } from '../subprocessEnvJail';
import { removeDirectoryLink } from '../directoryLink';
import {
  getActiveAgentDraftScopeId,
  getAgentDraftRevision,
  listAgentDrafts,
  type FilePatchDraft,
} from './agentDraftStore';

const execFileAsync = promisify(execFile);

/**
 * #201 — one git worktree and branch per EndO task. Verification (typecheck, tests, allowlisted
 * commands) never runs against the live tree: the task's file drafts are written into a worktree
 * on its own branch `endo/task-<scope>` (from HEAD), outside the repository
 * (`<tmp>/appendo-endo-sandboxes/<scope>`). The live tree is only changed when the user accepts
 * the proposal; the branch and worktree are removed when the task ends.
 */

const SANDBOX_ROOT_ENV = 'APPENDO_ENDO_SANDBOX_ROOT';
const GIT_TIMEOUT_MS = 180_000;

type SandboxState = {
  dir: string;
  branch: string;
  repoRoot: string;
  /** Paths written into the sandbox → whether HEAD had the file. */
  written: Map<string, boolean>;
  revision: number;
};

const sandboxes = new Map<string, SandboxState>();

export const getEndoSandboxRoot = (): string => (
  process.env[SANDBOX_ROOT_ENV]?.trim() || path.join(os.tmpdir(), 'appendo-endo-sandboxes')
);

const safeScopeSegment = (scopeId: string): string => scopeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'default';

/** #201 — the task branch EndO works on (never main, never a user branch). */
export const ENDO_TASK_BRANCH_PREFIX = 'endo/task-';
export const getEndoTaskBranch = (scopeId: string): string => `${ENDO_TASK_BRANCH_PREFIX}${safeScopeSegment(scopeId)}`;

const git = async (cwd: string, args: string[]) => execFileAsync('git', args, {
  cwd,
  timeout: GIT_TIMEOUT_MS,
  maxBuffer: 8_000_000,
  encoding: 'utf8',
  env: resolveJailedSubprocessEnv(),
});

const isInside = (root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
};

/**
 * #31 — delete a sandbox worktree without reaching the live checkout. The sandbox links the live
 * node_modules; with the link in place, worktree removal deleted live packages on Windows. If the
 * link cannot be removed, the directory is left for `git worktree prune` and manual cleanup.
 */
const removeSandboxDir = async (repoRoot: string, dir: string): Promise<boolean> => {
  try {
    removeDirectoryLink(path.join(dir, 'node_modules'));
  } catch {
    return false;
  }
  await git(repoRoot, ['worktree', 'remove', '--force', dir]).catch(() => undefined);
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
};

const createSandbox = async (scopeId: string): Promise<SandboxState> => {
  const repoRoot = path.resolve(getRepoRoot());
  const dir = path.join(getEndoSandboxRoot(), safeScopeSegment(scopeId));
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const branch = getEndoTaskBranch(scopeId);
  if (fs.existsSync(dir) && !(await removeSandboxDir(repoRoot, dir))) {
    throw new Error(`The sandbox ${dir} still links node_modules and was not removed.`);
  }
  await git(repoRoot, ['worktree', 'prune']).catch(() => undefined);
  // -B: a leftover branch from a crashed task is reset to HEAD instead of failing.
  await git(repoRoot, ['worktree', 'add', '-B', branch, dir, 'HEAD']);
  const nodeModules = path.join(repoRoot, 'node_modules');
  if (fs.existsSync(nodeModules) && !fs.existsSync(path.join(dir, 'node_modules'))) {
    fs.symlinkSync(nodeModules, path.join(dir, 'node_modules'), 'junction');
  }
  return { dir, branch, repoRoot, written: new Map(), revision: -1 };
};

const restoreWrittenFiles = async (state: SandboxState): Promise<void> => {
  for (const [relativePath, existedInHead] of state.written) {
    const absolute = path.join(state.dir, relativePath);
    if (existedInHead) {
      await git(state.dir, ['checkout', 'HEAD', '--', relativePath]).catch(() => undefined);
    } else {
      fs.rmSync(absolute, { force: true });
    }
  }
  state.written.clear();
};

export type EndoSandbox = {
  dir: string;
  branch: string;
  revision: number;
  draftedPaths: string[];
};

/**
 * Create (once per run) and refresh the sandbox so it holds HEAD + every pending file draft of
 * the current run. Returns null when there is nothing drafted (callers then use HEAD as-is).
 */
export const materializeEndoSandbox = async (): Promise<EndoSandbox | null> => {
  const fileDrafts = listAgentDrafts().filter((draft): draft is FilePatchDraft => draft.kind === 'file_patch');
  if (fileDrafts.length === 0) return null;
  const scopeId = getActiveAgentDraftScopeId();
  let state = sandboxes.get(scopeId);
  if (!state || !fs.existsSync(state.dir)) {
    state = await createSandbox(scopeId);
    sandboxes.set(scopeId, state);
  }
  const revision = getAgentDraftRevision();
  if (state.revision !== revision) {
    await restoreWrittenFiles(state);
    for (const draft of fileDrafts) {
      const absolute = path.resolve(state.dir, draft.path);
      // #201 hard rule — even in the sandbox only writable (non-core) paths are materialized.
      if (!isInside(state.dir, absolute) || !resolveEndoWriteTarget(draft.path).ok) continue;
      state.written.set(draft.path, draft.beforeContent !== undefined);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, draft.content, 'utf8');
    }
    state.revision = revision;
  }
  return { dir: state.dir, branch: state.branch, revision, draftedPaths: fileDrafts.map((draft) => draft.path) };
};

/** Remove the task's worktree and its branch. Safe to call when none exists. */
export const releaseEndoSandbox = async (scopeId: string): Promise<void> => {
  const state = sandboxes.get(scopeId);
  if (!state) return;
  sandboxes.delete(scopeId);
  await removeSandboxDir(state.repoRoot, state.dir);
  await git(state.repoRoot, ['worktree', 'prune']).catch(() => undefined);
  await git(state.repoRoot, ['branch', '-D', state.branch]).catch(() => undefined);
};

/** #201 — verify-before-finish bookkeeping: the draft revision that last verified clean. */
const verifiedRevisions = new Map<string, number>();

export const recordEndoVerifyPassed = (revision: number): void => {
  verifiedRevisions.set(getActiveAgentDraftScopeId(), revision);
};

export const hasUnverifiedFileDrafts = (): boolean => {
  const hasFileDraft = listAgentDrafts().some((draft) => draft.kind === 'file_patch');
  if (!hasFileDraft) return false;
  return verifiedRevisions.get(getActiveAgentDraftScopeId()) !== getAgentDraftRevision();
};

export const forgetEndoVerifyState = (scopeId: string): void => {
  verifiedRevisions.delete(scopeId);
};
