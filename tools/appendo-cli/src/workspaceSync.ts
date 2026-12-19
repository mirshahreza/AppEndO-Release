import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ProductFile } from './products';

export type WorkspaceSyncRule = ProductFile['appFiles'][number];

/** Name of the file (inside the staged folder) that lists directories to create in the live workspace. */
export const WORKSPACE_DIRS_FILE = '.appendo-dirs';

const globRe = (glob: string) => new RegExp(`^${glob.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`);

/** Tracked files of the repo (forward slashes): only committed content goes into a release. */
export function trackedFiles(repo: string): string[] {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return (r.stdout ?? '').split('\0').filter(Boolean);
}

/** Which files of one rule go into the release, as [repo path, workspace path]. Empty when `when` is missing. */
export function pickWorkspaceFiles(rule: WorkspaceSyncRule, tracked: readonly string[]): [string, string][] {
  const from = rule.from.replace(/\/+$/, '');
  const under = tracked.filter((f) => f.startsWith(`${from}/`)).map((f) => f.slice(from.length + 1));
  if (from && tracked.includes(from)) under.push('');
  const when = rule.when?.replace(/\/+$/, '');
  if (when && !under.some((f) => f === when || f.startsWith(`${when}/`))) return [];
  const wanted = (f: string) => {
    if (f.split('/').slice(0, -1).some((seg) => rule.exclude.includes(seg))) return false;
    if (!rule.paths) return true;
    return rule.paths.some((p) => (p.endsWith('/') ? f.startsWith(p) : p.includes('*') ? globRe(p).test(f) : f === p));
  };
  return under.filter((f) => f === '' || wanted(f)).map((f) => (f === '' ? [from, rule.to] : [`${from}/${f}`, path.posix.join(rule.to, f)]));
}

/** Copy the files of the rules under `outDir`; returns their paths there. */
export function stageRepoFiles(repo: string, rules: readonly WorkspaceSyncRule[], outDir: string, tracked: readonly string[] = trackedFiles(repo)): string[] {
  const staged: string[] = [];
  for (const rule of rules) {
    for (const [src, dest] of pickWorkspaceFiles(rule, tracked)) {
      const to = path.join(outDir, dest);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(repo, src), to);
      staged.push(dest);
    }
  }
  return staged;
}

/**
 * Stage the product's workspace files under `outDir` (the archive's workspace-sync/ folder). The server copies the
 * folder into the live workspace without deleting anything (appendo-server.sh sync-workspace).
 */
export function stageWorkspaceSync(repo: string, rules: readonly WorkspaceSyncRule[], outDir: string, tracked: readonly string[] = trackedFiles(repo)): string[] {
  const staged: string[] = [];
  const dirs: string[] = [];
  for (const rule of rules) {
    const files = pickWorkspaceFiles(rule, tracked);
    if (files.length === 0) continue;
    dirs.push(rule.to === '.' ? '' : rule.to, ...rule.dirs.map((d) => path.posix.join(rule.to, d)));
    for (const [src, dest] of files) {
      const to = path.join(outDir, dest);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(repo, src), to);
      staged.push(dest);
    }
  }
  if (staged.length > 0) fs.writeFileSync(path.join(outDir, WORKSPACE_DIRS_FILE), `${[...new Set(dirs.filter((d) => d && d !== '.'))].join('\n')}\n`);
  return staged;
}
