import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ProductFile } from './products';
import { formatSecretHits, scanTree } from './secretScan';
import { CliError, appendoHome, formatGitFailure, GIT_MAX_BUFFER } from './util';
import { releaseTag, workflowFileName, workflowYaml, type ReleasePart } from './workflows';

const g = (cwd: string, args: string[], allowFail = false) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (r.error && !allowFail) throw new CliError(`git ${args[0]} failed: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) throw new CliError(formatGitFailure(args[0] ?? 'git', r.stderr || '', r.stdout || ''));
  return { ok: r.status === 0, out: (r.stdout ?? '').trim() };
};

/** The Built repo remote. APPENDO_BUILT_REMOTE_<PRODUCT> overrides it (the e2e points it at a bare repo). */
export function builtRemote(product: ProductFile, env: NodeJS.ProcessEnv = process.env): string {
  if (product.target.type !== 'git-push') throw new CliError(`${product.id} is not a git-push product`);
  const key = `APPENDO_BUILT_REMOTE_${product.id.toUpperCase().replace(/-/g, '_')}`;
  return env[key] || `https://github.com/${product.target.repo}.git`;
}

/**
 * Replace the Built repo's tree with the release tree (+ workflows), commit, push main, then push the part tag.
 * Returns the tag. Pushing the same version again is a no-op when the tag already points at that tree;
 * a tag that exists with a different tree is refused (a stale tag from an earlier failed build).
 */
export function pushBuilt(options: { product: ProductFile; stageDir: string; version: string; part: ReleasePart; flags: string[]; env?: NodeJS.ProcessEnv; log?: (s: string) => void }): { tag: string; commit: string; pushed: boolean } {
  const { product, stageDir, version, part } = options;
  const env = options.env ?? process.env;
  const log = options.log ?? (() => undefined);
  const remote = builtRemote(product, env);
  const work = path.join(appendoHome(env), 'built', product.id);
  if (!fs.existsSync(path.join(work, '.git'))) {
    fs.mkdirSync(work, { recursive: true });
    g(work, ['init', '-q', '-b', 'main']);
    g(work, ['remote', 'add', 'origin', remote]);
  }
  g(work, ['remote', 'set-url', 'origin', remote]);
  g(work, ['config', 'user.name', 'appendo release']);
  g(work, ['config', 'user.email', 'appendo-release@users.noreply.github.com']);
  // The server checks a signature over the exact bytes, so git must not change line endings here.
  g(work, ['config', 'core.autocrlf', 'false']);
  fs.mkdirSync(path.join(work, '.git', 'info'), { recursive: true });
  fs.writeFileSync(path.join(work, '.git', 'info', 'attributes'), '* -text\n');
  const fetched = g(work, ['fetch', '-q', '--tags', '--force', 'origin', 'main'], true).ok;
  if (fetched) g(work, ['checkout', '-q', '-B', 'main', 'origin/main']);
  const tag = releaseTag(product.id, part, version);
  const remoteTag = g(work, ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], true).out;
  for (const name of fs.readdirSync(work)) if (name !== '.git') fs.rmSync(path.join(work, name), { recursive: true, force: true });
  fs.cpSync(stageDir, work, { recursive: true });
  fs.mkdirSync(path.join(work, '.github', 'workflows'), { recursive: true });
  for (const p of ['db', 'app'] as const) fs.writeFileSync(path.join(work, '.github', 'workflows', workflowFileName(p)), workflowYaml(product, p));
  // Bundled code is scanned as source before it is bundled; library code in it trips the patterns.
  const hits = scanTree(work).filter((h) => !h.file.startsWith('app/dist/assets/') && h.file !== 'db/appendo-db.cjs');
  if (hits.length > 0) throw new CliError(`Refusing to push: secrets in the Built tree:\n${formatSecretHits(hits)}`);
  g(work, ['add', '-A']);
  if (remoteTag) {
    // Same version, same tree: a no-op (e.g. a resumed run). Same version, different tree: the tag is stale
    // (an earlier failed build took it). Pushing nothing would leave the server on the old tree, so stop.
    const staged = g(work, ['write-tree']).out;
    g(work, ['fetch', '-q', '--force', 'origin', `refs/tags/${tag}:refs/tags/${tag}`]);
    const existing = g(work, ['rev-parse', `refs/tags/${tag}^{tree}`]).out;
    if (existing === staged) {
      log(`${tag} is already in the Built repo with this tree; nothing to push`);
      return { tag, commit: remoteTag.split(/\s/)[0], pushed: false };
    }
    g(work, ['reset', '-q', '--hard', 'HEAD'], true);
    throw new CliError(
      `${tag} is already in the Built repo with a different tree (tag ${existing.slice(0, 12)}, this build ${staged.slice(0, 12)}). Nothing was pushed. ` +
        `Release a new version (bump products/${product.id}.product.json and release-state/${product.id}.json), or remove the stale tag on purpose.`,
    );
  }
  const marker = options.flags.length > 0 ? ` [${options.flags.join('] [')}]` : '';
  g(work, ['commit', '-q', '--allow-empty', '-m', `${product.id} ${part} v${version}${marker}`]);
  g(work, ['push', '-q', 'origin', 'main']);
  g(work, ['tag', '-f', tag]);
  g(work, ['push', '-q', 'origin', `refs/tags/${tag}`]);
  return { tag, commit: g(work, ['rev-parse', 'HEAD']).out, pushed: true };
}

export type WorkflowRun = { id: number; status: string; conclusion: string | null; head_branch: string; html_url: string; path?: string };

/** Minimal GitHub Actions client; a fake one is passed in tests. */
export type ActionsApi = {
  listRuns: (repo: string) => Promise<WorkflowRun[]>;
  cancel: (repo: string, id: number) => Promise<void>;
};

/** The owner's `gh` login, read at run time. Never stored, never printed. Empty when gh is missing or signed out. */
export function ghAuthToken(): string {
  const r = spawnSync('gh', ['auth', 'token', '--hostname', 'github.com'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000 });
  return r.status === 0 ? (r.stdout ?? '').trim() : '';
}

/** Token to follow workflow runs: APPENDO_GITHUB_TOKEN, else GH_TOKEN, else GITHUB_TOKEN, else the `gh` CLI login. */
export function githubToken(env: NodeJS.ProcessEnv = process.env, fromGh: () => string = ghAuthToken): string | null {
  const fromEnv = env.APPENDO_GITHUB_TOKEN || env.GH_TOKEN || env.GITHUB_TOKEN;
  if (fromEnv) return fromEnv;
  try {
    return fromGh() || null;
  } catch {
    return null;
  }
}

export function githubActionsApi(env: NodeJS.ProcessEnv = process.env, fromGh: () => string = ghAuthToken): ActionsApi | null {
  const token = githubToken(env, fromGh);
  if (!token) return null;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  const githubFetch = async (url: string, init?: RequestInit, attempts = 4): Promise<Response> => {
    let last: unknown;
    for (let i = 0; i < attempts; i += 1) {
      try {
        const res = await fetch(url, init);
        if (res.ok || res.status === 409 || (res.status < 500 && res.status !== 429)) return res;
        last = new Error(`GitHub API ${res.status}`);
      } catch (error) {
        last = error;
      }
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
    throw last instanceof Error ? last : new CliError(String(last));
  };
  return {
    listRuns: async (repo) => {
      const res = await githubFetch(`https://api.github.com/repos/${repo}/actions/runs?per_page=30`, { headers });
      if (!res.ok) throw new CliError(`GitHub API ${res.status} listing runs of ${repo}`);
      return ((await res.json()) as { workflow_runs: WorkflowRun[] }).workflow_runs;
    },
    cancel: async (repo, id) => {
      const res = await githubFetch(`https://api.github.com/repos/${repo}/actions/runs/${id}/cancel`, { method: 'POST', headers });
      if (!res.ok && res.status !== 409) throw new CliError(`GitHub API ${res.status} cancelling run ${id}`);
    },
  };
}

export const openRuns = (runs: readonly WorkflowRun[]) => runs.filter((r) => r.status !== 'completed' && /appendo-(db|app)\.yml$/.test(r.path ?? 'appendo-app.yml'));

/**
 * Wait for the tag's workflow. No start within `startTimeoutMin` = a clear stop (never a silent switch to ssh).
 */
export async function waitForRun(options: { api: ActionsApi; repo: string; tag: string; startTimeoutMin: number; pollMs?: number; maxMin?: number; log?: (s: string) => void }): Promise<WorkflowRun> {
  const poll = options.pollMs ?? 10_000;
  const startBy = Date.now() + options.startTimeoutMin * 60_000;
  const endBy = Date.now() + (options.maxMin ?? 70) * 60_000;
  // Ignore completed runs already on this tag (re-push after failure); accept newer ids or any still-running run.
  let completedBaseline: number | null = null;
  let seen: WorkflowRun | undefined;
  for (;;) {
    const runs = await options.api.listRuns(options.repo);
    const matching = runs.filter((r) => r.head_branch === options.tag).sort((a, b) => b.id - a.id);
    if (completedBaseline === null) {
      completedBaseline = matching.find((r) => r.status === 'completed')?.id ?? 0;
    }
    seen = matching.find((r) => r.status !== 'completed' || r.id > completedBaseline!);
    if (seen) {
      if (seen.status === 'completed') return seen;
      if (Date.now() > endBy) throw new CliError(`The ${options.tag} run is still going after ${options.maxMin ?? 70} min: ${seen.html_url}`);
    } else if (Date.now() > startBy) {
      throw new CliError(`No GitHub Actions run started for ${options.tag} within ${options.startTimeoutMin} min.\nCheck the Built repo's Actions (enabled? secrets set?). To deploy over ssh instead, run again with --via ssh.`);
    }
    await new Promise((r) => setTimeout(r, poll));
  }
}
