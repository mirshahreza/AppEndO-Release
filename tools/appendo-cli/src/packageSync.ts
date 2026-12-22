import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewritePackageManifest } from './publishPlatform';
import { authorEnv, gitEnvWithToken, resolveGitAuthor, runGit, sourceRevision, summarizeTreeDiff } from './publicExport';
import { CliError, GIT_MAX_BUFFER } from './util';

export type PackageRepoEntry = {
  id: string;
  repo: string;
  devBranch: string;
  stagingDir: string;
  refreshFromPlatform?: { platformDir: string; packageDir: string };
};

export type PackageSyncTarget = {
  id: string;
  repo: string;
  branch: string;
  stagingDir: string;
  refreshFromPlatform?: { platformDir: string; packageDir: string };
};

export type SyncRow = {
  repo: string;
  branch: string;
  oldSha: string;
  newSha: string;
  fileCount: number;
  added: number;
  removed: number;
  changed: number;
  note: string;
  ok: boolean;
};

/** `package/branch=sha` pairs, or a JSON file of `{ "<package-id>": { "<branch>": "<sha>" } }`. */
export function parseRepairHistory(spec: string, repoRoot: string): Map<string, string> {
  const direct = path.resolve(spec);
  const fromRoot = path.resolve(repoRoot, spec);
  const file = fs.existsSync(direct) ? direct : fs.existsSync(fromRoot) ? fromRoot : '';
  if (file) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string | Record<string, string>>;
    const map = new Map<string, string>();
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') {
        assertRepairSha(value, key);
        map.set(key, value);
      } else {
        for (const [branch, sha] of Object.entries(value)) {
          assertRepairSha(sha, `${key}/${branch}`);
          map.set(`${key}/${branch}`, sha);
        }
      }
    }
    if (map.size === 0) throw new CliError(`Repair history file ${file} has no parents.`);
    return map;
  }
  const map = new Map<string, string>();
  for (const part of spec.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.lastIndexOf('=');
    if (eq <= 0) throw new CliError(`Repair history entry must be branch=sha: ${trimmed}`);
    const sha = trimmed.slice(eq + 1).trim();
    assertRepairSha(sha, trimmed);
    map.set(trimmed.slice(0, eq).trim(), sha);
  }
  if (map.size === 0) throw new CliError('Repair history is empty.');
  return map;
}

function assertRepairSha(sha: string, label: string): void {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new CliError(`Repair parent for ${label} is not a commit sha.`);
}

export function repairParentFor(parents: ReadonlyMap<string, string>, packageId: string, branch: string): string | undefined {
  return parents.get(`${packageId}/${branch}`)
    ?? parents.get(`${packageId}:${branch}`)
    ?? parents.get(branch);
}

const DIST_RE = /(^|[^a-z0-9])dist([^a-z0-9]|$)/i;

export function assertNotDistTarget(value: string): void {
  if (DIST_RE.test(value)) {
    throw new CliError(`Refusing to update a Dist repo (${value}). sync never touches a *-Dist repository.`);
  }
}

export function loadPackageRepos(configPath?: string): PackageRepoEntry[] {
  const file = configPath ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../package-repos.json');
  if (!fs.existsSync(file)) {
    throw new CliError(`No package list at ${file}. It names private repositories, so it stays out of git: copy package-repos.example.json to package-repos.json and fill it in.`);
  }
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { packages?: PackageRepoEntry[] };
  const packages = parsed.packages ?? [];
  if (packages.length === 0) throw new CliError(`No packages in ${file}.`);
  for (const entry of packages) {
    assertNotDistTarget(entry.id);
    assertNotDistTarget(entry.repo);
    assertNotDistTarget(entry.devBranch);
    assertNotDistTarget(entry.stagingDir);
  }
  return packages;
}

export function planPackageSync(packages: readonly PackageRepoEntry[], selector: string, includeMain: boolean): PackageSyncTarget[] {
  const name = selector.trim();
  if (!name) throw new CliError('Usage: appendo sync-package <name|--all> [--main] [--dry-run] [--token-env NAME]');
  assertNotDistTarget(name);
  const chosen = name === '--all' || name === 'all'
    ? [...packages]
    : packages.filter((entry) => entry.id === name);
  if (chosen.length === 0) {
    throw new CliError(`Unknown package "${name}". Known: ${packages.map((entry) => entry.id).join(', ')}.`);
  }
  const targets: PackageSyncTarget[] = [];
  for (const entry of chosen) {
    targets.push({ ...entry, branch: entry.devBranch });
    if (includeMain) targets.push({ ...entry, branch: 'main' });
  }
  for (const target of targets) assertNotDistTarget(`${target.repo} ${target.branch}`);
  return targets;
}

export function isPackageImplementationShim(text: string): boolean {
  return text.includes('Implementation lives in the');
}

/** Copy current non-shim ETL sources over the staged package so the publish does not lag the platform tree. */
export function refreshEtlFromPlatform(platformRoot: string, stagedPackage: string, map: { platformDir: string; packageDir: string }): string[] {
  const fromRoot = path.join(platformRoot, map.platformDir);
  const toRoot = path.join(stagedPackage, map.packageDir);
  if (!fs.existsSync(fromRoot)) return [];
  const copied: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = path.relative(fromRoot, abs).split(path.sep).join('/');
      if (rel.split('/').includes('__tests__') || name.includes('.test.')) continue;
      if (fs.statSync(abs).isDirectory()) {
        walk(abs);
        continue;
      }
      const text = fs.readFileSync(abs, 'utf8');
      if (text.includes('\u0000')) continue;
      if (isPackageImplementationShim(text)) continue;
      const dest = path.join(toRoot, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(abs, dest);
      copied.push(rel);
    }
  };
  walk(fromRoot);
  return copied;
}

/** A package that already installs @appendo/platform from AppEndO-Release is left alone. */
export function packageJsonPinsPlatform(text: string): boolean {
  try {
    const pkg = JSON.parse(text) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const spec = pkg.devDependencies?.['@appendo/platform'] ?? pkg.dependencies?.['@appendo/platform'];
    return typeof spec === 'string' && spec.includes('AppEndO-Release') && spec.includes('appendo-platform-');
  } catch {
    return false;
  }
}

export function applyPlatformVersion(stagedDir: string, version: string): void {
  const file = path.join(stagedDir, 'package.json');
  if (!fs.existsSync(file)) return;
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  fs.writeFileSync(file, `${JSON.stringify(rewritePackageManifest(pkg, version), null, 2)}\n`);
}

export function stagePackageTree(platformRoot: string, target: PackageSyncTarget, platformVersion?: string): { dir: string; refreshed: string[] } {
  const source = path.join(platformRoot, target.stagingDir);
  if (!fs.existsSync(source)) throw new CliError(`Package tree is missing: ${target.stagingDir}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pkg-stage-'));
  fs.cpSync(source, dir, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== '.git' && base !== 'node_modules' && base !== 'dist';
    },
  });
  const refreshed = target.refreshFromPlatform
    ? refreshEtlFromPlatform(platformRoot, dir, target.refreshFromPlatform)
    : [];
  if (platformVersion) applyPlatformVersion(dir, platformVersion);
  return { dir, refreshed };
}

function listFiles(root: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(root)) return out;
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === '.git') continue;
      const abs = path.join(dir, name);
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else out.push(path.relative(root, abs).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

function gitQuiet(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv): { status: number; stderr: string; stdout: string } {
  const child = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (child.error) return { status: 1, stderr: child.error.message, stdout: '' };
  return { status: child.status ?? 1, stderr: child.stderr || '', stdout: child.stdout || '' };
}

function snapshotBranch(clone: string, branch: string, env: NodeJS.ProcessEnv): { state: 'ok' | 'missing' | 'not-fetched'; sha: string; files: string[] } {
  const child = gitQuiet(clone, ['fetch', '-q', 'origin', branch], env);
  if (child.status !== 0) {
    const detail = `${child.stderr} ${child.stdout}`;
    const missing = /couldn't find remote ref|remote ref .* not found|not our ref/i.test(detail);
    return { state: missing ? 'missing' : 'not-fetched', sha: missing ? 'missing' : 'not-fetched', files: [] };
  }
  const sha = runGit(clone, ['rev-parse', 'FETCH_HEAD'], env);
  const listed = gitQuiet(clone, ['ls-tree', '-r', '--name-only', 'FETCH_HEAD'], env);
  if (listed.status !== 0) throw new CliError(`git ls-tree failed: ${listed.stderr.trim()}`);
  return { state: 'ok', sha, files: listed.stdout.split('\n').filter(Boolean).sort() };
}

function stagedTreeHash(gitDir: string, workTree: string, env: NodeJS.ProcessEnv): string {
  const index = path.join(path.dirname(gitDir), `index-${process.pid}`);
  fs.rmSync(index, { force: true });
  const treeEnv = { ...env, GIT_DIR: gitDir, GIT_INDEX_FILE: index, GIT_WORK_TREE: workTree };
  runGit(workTree, ['add', '-A'], treeEnv);
  return runGit(workTree, ['write-tree'], treeEnv);
}

function commitTree(cwd: string, env: NodeJS.ProcessEnv, tree: string, parent: string | null, message: string): string {
  const args = ['commit-tree', tree, '-m', message];
  if (parent) args.splice(2, 0, '-p', parent);
  return runGit(cwd, args, env);
}

function isAncestor(cwd: string, ancestor: string, descendant: string, env: NodeJS.ProcessEnv): boolean {
  return gitQuiet(cwd, ['merge-base', '--is-ancestor', ancestor, descendant], env).status === 0;
}

export function forceWithLeaseArg(branch: string, expectedSha: string): string {
  return `--force-with-lease=refs/heads/${branch}:${expectedSha}`;
}

/**
 * Commit the staged tree on top of each branch tip and push without force.
 * An unchanged tree makes no commit. `--main` fast-forwards to the dev commit
 * when main is an ancestor of that commit; otherwise it gets its own commit.
 * Repair mode re-parents the current tip and is the only force push.
 */
export function publishPreparedTree(options: {
  repo: string;
  packageId: string;
  remote: string;
  branches: readonly string[];
  stagedDir: string;
  message: string;
  dryRun: boolean;
  env: NodeJS.ProcessEnv;
  author?: { name: string; email: string };
  repairParents?: ReadonlyMap<string, string>;
  confirmForce?: boolean;
  /** Initial setup only. A branch that already pins @appendo/platform is not overwritten. */
  skipIfConsumingPlatform?: boolean;
}): SyncRow[] {
  assertNotDistTarget(options.repo);
  for (const branch of options.branches) assertNotDistTarget(branch);
  if (options.repairParents && !options.confirmForce) {
    throw new CliError('Repairing history force-pushes with lease. Pass --confirm-force.');
  }
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pkg-clone-'));
  const clone = path.join(parent, 'repo');
  fs.mkdirSync(clone);
  const env = options.author ? authorEnv(options.env, options.author) : options.env;
  const rows: SyncRow[] = [];
  try {
    runGit(clone, ['init', '-q'], env);
    runGit(clone, ['remote', 'add', 'origin', options.remote], env);
    const gitDir = path.join(clone, '.git');
    const tree = stagedTreeHash(gitDir, options.stagedDir, env);
    const after = listFiles(options.stagedDir);
    let devCommit = '';
    for (const branch of options.branches) {
      const snap = snapshotBranch(clone, branch, env);
      const summary = summarizeTreeDiff(snap.files, after);
      const base = {
        repo: options.repo,
        branch,
        oldSha: snap.sha,
        fileCount: after.length,
        added: snap.state === 'ok' || snap.state === 'missing' ? summary.added : after.length,
        removed: snap.state === 'ok' ? summary.removed : 0,
        changed: snap.state === 'ok' ? summary.changed : 0,
      };
      if (snap.state === 'not-fetched') {
        rows.push({
          ...base,
          newSha: options.dryRun ? 'dry-run' : 'failed',
          note: 'Could not fetch this private package branch. Nothing was pushed. Re-run on a machine with GITHUB_APPENDO_TOKEN that can read the package repo. A dry run still does not push.',
          ok: false,
        });
        continue;
      }
      try {
        const repairParent = options.repairParents?.size
          ? repairParentFor(options.repairParents, options.packageId, branch)
          : undefined;
        if (options.repairParents?.size && !repairParent) {
          rows.push({ ...base, newSha: 'failed', note: `no repair parent for ${options.packageId}/${branch}`, ok: false });
          continue;
        }
        if (repairParent) {
          if (snap.state !== 'ok') {
            rows.push({ ...base, newSha: 'failed', note: 'repair needs an existing branch tip', ok: false });
            continue;
          }
          const tipTree = runGit(clone, ['rev-parse', `${snap.sha}^{tree}`], env);
          if (tipTree !== tree) {
            rows.push({
              ...base,
              newSha: 'failed',
              note: `repair refused: remote tip tree ${tipTree.slice(0, 12)} is not the staged tree ${tree.slice(0, 12)}`,
              ok: false,
            });
            continue;
          }
          const fetchedParent = gitQuiet(clone, ['fetch', '-q', 'origin', repairParent], env);
          if (fetchedParent.status !== 0 || gitQuiet(clone, ['cat-file', '-t', repairParent], env).stdout.trim() !== 'commit') {
            rows.push({ ...base, newSha: 'failed', note: `could not fetch repair parent ${repairParent}`, ok: false });
            continue;
          }
          if (options.dryRun) {
            rows.push({ ...base, newSha: 'dry-run', note: `would reparent onto ${repairParent} with --force-with-lease`, ok: true });
            continue;
          }
          const message = `Restore ${options.repo} ${branch} history onto ${repairParent}\n\n[skip ci]`;
          const newSha = commitTree(clone, env, tipTree, repairParent, message);
          runGit(clone, ['push', '-q', forceWithLeaseArg(branch, snap.sha), 'origin', `${newSha}:refs/heads/${branch}`], env);
          rows.push({ ...base, newSha, note: `reparented onto ${repairParent}`, ok: true });
          if (branch !== 'main') devCommit = newSha;
          continue;
        }
        if (snap.state === 'ok' && options.skipIfConsumingPlatform) {
          const shown = gitQuiet(clone, ['show', `${snap.sha}:package.json`], env);
          if (shown.status === 0 && packageJsonPinsPlatform(shown.stdout)) {
            rows.push({ ...base, newSha: snap.sha, note: 'already consumes @appendo/platform; not overwritten', ok: true });
            if (branch !== 'main') devCommit = snap.sha;
            continue;
          }
        }
        if (snap.state === 'ok') {
          const tipTree = runGit(clone, ['rev-parse', `${snap.sha}^{tree}`], env);
          if (tipTree === tree) {
            rows.push({ ...base, newSha: snap.sha, note: 'unchanged; no commit', ok: true });
            if (branch !== 'main') devCommit = snap.sha;
            continue;
          }
          if (branch === 'main' && devCommit && isAncestor(clone, snap.sha, devCommit, env)) {
            if (!options.dryRun) runGit(clone, ['push', '-q', 'origin', `${devCommit}:refs/heads/${branch}`], env);
            rows.push({ ...base, newSha: options.dryRun ? 'dry-run' : devCommit, note: 'fast-forward to the dev commit', ok: true });
            continue;
          }
          if (options.dryRun) {
            rows.push({ ...base, newSha: 'dry-run', note: `would commit on ${snap.sha}`, ok: true });
            continue;
          }
          const newSha = commitTree(clone, env, tree, snap.sha, options.message);
          runGit(clone, ['push', '-q', 'origin', `${newSha}:refs/heads/${branch}`], env);
          rows.push({ ...base, newSha, note: `committed on ${snap.sha}`, ok: true });
          if (branch !== 'main') devCommit = newSha;
          continue;
        }
        const reused = branch === 'main' && devCommit ? devCommit : '';
        if (options.dryRun) {
          rows.push({ ...base, newSha: 'dry-run', note: reused ? 'would create main at the dev commit' : 'target branch does not exist yet', ok: true });
          continue;
        }
        const newSha = reused || commitTree(clone, env, tree, null, options.message);
        runGit(clone, ['push', '-q', 'origin', `${newSha}:refs/heads/${branch}`], env);
        rows.push({ ...base, newSha, note: reused ? 'created at the dev commit' : 'created', ok: true });
        if (branch !== 'main') devCommit = newSha;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        rows.push({ ...base, newSha: 'failed', note: message, ok: false });
      }
    }
    return rows;
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
}

export function formatSyncTable(rows: readonly SyncRow[]): string {
  const lines = ['repo|branch|old sha|new sha'];
  for (const row of rows) lines.push(`${row.repo}|${row.branch}|${row.oldSha}|${row.newSha}`);
  return lines.join('\n');
}

export function gitEnvForSync(env: NodeJS.ProcessEnv, tokenEnvName: string): NodeJS.ProcessEnv {
  return gitEnvWithToken(env, tokenEnvName);
}

export function platformSha(root: string): string {
  return sourceRevision(root);
}
