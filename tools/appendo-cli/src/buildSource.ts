import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isVerticalProductExcludedVerticalRel, sanitizeVerticalProductSourceTree } from '../../../scripts/release-cut/verticalProductSourceExclusion';
import type { ProductFile } from './products';
import { slug } from './util';
import { trackedFiles } from './workspaceSync';

/** Local, untracked inputs the packs read (designer drafts are not committed), copied into a snapshot when present. */
export const SNAPSHOT_LOCAL_INPUTS = ['settings.json', 'workspace/designer/drafts', 'workspace/designer/connectors'] as const;
/** Big local folders linked into a snapshot instead of copied. */
export const SNAPSHOT_LINKS = ['node_modules', 'packages-storage/libs'] as const;

export type BuildSource = { root: string; tracked: string[]; snapshot: boolean };

/** The main working tree of this clone (a linked worktree reports the main one through its git common dir). */
export function mainTreeRoot(repo: string): string {
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo, encoding: 'utf8' });
  const common = r.status === 0 ? r.stdout.trim() : '';
  if (!common) return path.resolve(repo);
  const abs = path.resolve(repo, common);
  return path.basename(abs) === '.git' ? path.dirname(abs) : path.resolve(repo);
}

/**
 * The clean build copy of a product lives BESIDE the main tree, never inside any repo or under the appendo home:
 * <parent of the main tree>/<main tree name>-build-<product> (for example C:/Workspace/Projects/AppEndO-build-private-vertical; // appendo-secret-scan: allow
 * a second product gets its own AppEndO-build-optional-product). APPENDO_BUILD_SRC_BASE names another parent folder.
 */
export function defaultBuildSourceRoot(repo: string, productId: string, env: NodeJS.ProcessEnv = process.env): string {
  const main = mainTreeRoot(repo);
  const base = env.APPENDO_BUILD_SRC_BASE?.trim() ? path.resolve(env.APPENDO_BUILD_SRC_BASE.trim()) : path.dirname(main);
  return path.join(base, `${path.basename(main)}-build-${slug(productId)}`);
}

const insideOrSame = (child: string, parent: string): boolean => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/** The build copy is wiped before every build: it must be a folder of its own, never the repo, inside it, or above it. */
export function assertBuildSourceRootIsSafe(repo: string, root: string): void {
  const main = mainTreeRoot(repo);
  for (const tree of [repo, main]) {
    if (insideOrSame(root, tree)) throw new Error(`Refusing to build in "${root}": it is inside the repository "${tree}". The build copy must live beside it.`);
    if (insideOrSame(tree, root)) throw new Error(`Refusing to build in "${root}": it contains the repository "${tree}".`);
  }
}

/**
 * Where a release is built. Without `sourceSnapshot` that is the repo itself. With it, a fresh copy of the tracked files
 * (plus the local pack inputs) in defaultBuildSourceRoot (beside the main tree), sanitized like the old Built-tree snapshot:
 * `private-vertical` drops optional-product/optional-product paths and strips marked blocks. node_modules and packages-storage/libs are linked.
 */
export function prepareBuildSource(repo: string, product: ProductFile, env: NodeJS.ProcessEnv = process.env, rootOverride?: string): BuildSource {
  const all = trackedFiles(repo);
  if (!product.sourceSnapshot) return { root: repo, tracked: all, snapshot: false };
  const root = rootOverride ?? defaultBuildSourceRoot(repo, product.id, env);
  assertBuildSourceRootIsSafe(repo, root);
  const excluded = (rel: string) => isVerticalProductExcludedVerticalRel(rel);
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  for (const rel of all) {
    if (excluded(rel)) continue;
    const from = path.join(repo, rel);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.copyFileSync(from, path.join(root, rel));
  }
  for (const rel of SNAPSHOT_LOCAL_INPUTS) {
    const from = path.join(repo, rel);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(root, rel), { recursive: true, force: true });
  }
  sanitizeVerticalProductSourceTree(root);
  for (const rel of SNAPSHOT_LINKS) {
    const from = path.join(repo, rel);
    if (!fs.existsSync(from)) continue;
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.rmSync(path.join(root, rel), { recursive: true, force: true });
    fs.symlinkSync(from, path.join(root, rel), 'junction');
  }
  const tracked = all.filter((rel) => !excluded(rel) && fs.existsSync(path.join(root, rel)));
  return { root, tracked, snapshot: true };
}