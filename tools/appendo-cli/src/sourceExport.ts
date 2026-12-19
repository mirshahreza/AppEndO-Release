import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { formatTraceHits, scanForTraces } from './guards';
import { forbiddenTermsFor, type Catalog, type ProductFile } from './products';
import { formatSecretHits, forbiddenExportPathHits, scanStaged, scanTree, SOURCE_EXPORT_DEFAULT_EXCLUDES, globToRegExp } from './secretScan';
import { CliError, appendoHome, type Args } from './util';

/**
 * source-export (issue #200): the public edition is a snapshot of the platform + the product's public packages.
 * - left out: every package the product does not list (folder + its `sources` globs, its brand assets under
 *   `public/assets/<id>/`, `public/assets/workspace/portals/<id>/` and `workspace/assets/portals/<id>/`, and every
 *   platform-registry row whose `ownerPackageId` is that package), every other product file,
 *   release-state, the default public-export excludes (hub indexes, operator settings, .env, package-storage),
 *   and the target's `exclude` globs;
 * - hard stops (nothing is pushed): a secret or hygiene hit anywhere in the tree (values never printed), a
 *   default-excluded path that still appears, or a word of a forbidden package in the tree or in the build
 *   output (dist is scanned, not exported). The same secret scan runs again after `git add`, before push;
 * - package blocks: lines from `appendo-package:<id>:start` to `appendo-package:<id>:end` (any comment syntax) are
 *   left out of the public copy when the product does not list package <id>, and so are the `// <id>-product-exclude`
 *   build-marker lines of such a package (their content stays and carries its own package block when needed).
 *   Unbalanced or nested blocks stop the export;
 * - the public copy of each `target.scrubSqlComments` file has forbidden words removed from its `--` comment lines
 *   (checksummed SQL whose private bytes must not change); nothing else in the tree is rewritten;
 * - the public repo gets one snapshot commit per export with a short message; private history never travels.
 */

const g = (cwd: string, args: string[], allowFail = false, env?: NodeJS.ProcessEnv) => {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0 && !allowFail) throw new CliError(`git ${args.join(' ')}: ${(r.stderr || r.stdout).trim().slice(-800)}`);
  return { ok: r.status === 0, out: (r.stdout ?? '').trim() };
};

export function exportRemote(product: ProductFile, env: NodeJS.ProcessEnv = process.env): string {
  if (product.target.type !== 'source-export') throw new CliError(`${product.id} is not a source-export product`);
  const key = `APPENDO_EXPORT_REMOTE_${product.id.toUpperCase().replace(/-/g, '_')}`;
  return env[key] || `https://github.com/${product.target.repo}.git`;
}

/** Folders where a package keeps its brand assets outside `packages/<id>/` (one sub-folder per package id). */
export const PACKAGE_ASSET_ROOTS = ['public/assets/', 'public/assets/workspace/portals/', 'workspace/assets/portals/'] as const;
const PLATFORM_REGISTRY_ROOT = 'workspace/platform-registry/';

/** `ownerPackageId` of a platform-registry row (page module, route binding, navigation, shell), or null. */
export function registryRowOwner(repo: string, rel: string): string | null {
  if (!rel.startsWith(PLATFORM_REGISTRY_ROOT) || !rel.endsWith('.json')) return null;
  try {
    const row = JSON.parse(fs.readFileSync(path.join(repo, rel), 'utf8')) as { ownerPackageId?: unknown };
    return typeof row?.ownerPackageId === 'string' && row.ownerPackageId ? row.ownerPackageId : null;
  } catch {
    return null;
  }
}

/** Repo-relative tracked files that go into the public tree. */
export function publicFiles(repo: string, catalog: Catalog, product: ProductFile): string[] {
  if (product.target.type !== 'source-export') throw new CliError(`${product.id} is not a source-export product`);
  const leftOut: RegExp[] = [/^release-state\//, ...SOURCE_EXPORT_DEFAULT_EXCLUDES.map(globToRegExp), ...product.target.exclude.map(globToRegExp)];
  const otherPackages = new Set<string>();
  for (const p of catalog.packages.values()) {
    if (product.packages.includes(p.id)) continue;
    otherPackages.add(p.id);
    leftOut.push(new RegExp(`^packages/${p.id}/`), ...p.sources.map(globToRegExp));
    for (const root of PACKAGE_ASSET_ROOTS) leftOut.push(new RegExp(`^${root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${p.id}/`));
  }
  // Product files are private (they name what each product forbids); the export writes a public one of its own.
  leftOut.push(/^products\//);
  return g(repo, ['ls-files', '-z']).out.split('\0').filter(Boolean)
    .filter((rel) => !leftOut.some((re) => re.test(rel)))
    // Registry rows a left-out package owns (its pages, routes, navigation and shell) go with the package.
    .filter((rel) => {
      const owner = registryRowOwner(repo, rel);
      return owner === null || !otherPackages.has(owner);
    });
}

/** Text files the export reads for package blocks (JSON has no comments; it never carries them). */
const PACKAGE_BLOCK_TEXT = /\.(c?js|mjs|jsx?|tsx?|html|css|md|txt|sh|ya?ml)$/i;
const PACKAGE_BLOCK = /appendo-package:([a-z][a-z0-9-]*):(start|end)(?![\w-])/;
const BUILD_MARKER_LINE = /^[ \t]*\/\/ ([a-z][a-z0-9-]*)-product-exclude:(start|end)[ \t]*\r?\n?$/;

/** Packages the product neither lists nor needs: their code, assets and package blocks stay private. */
export function packagesLeftOut(catalog: Catalog, product: ProductFile): Set<string> {
  return new Set([...catalog.packages.keys()].filter((id) => !product.packages.includes(id)));
}

/** Drops package blocks (and build-marker lines) of packages for which `drop(id)` is true. */
export function stripPackageBlocks(text: string, drop: (id: string) => boolean, file = ''): string {
  if (!text.includes('appendo-package:') && !text.includes('-product-exclude:')) return text;
  const out: string[] = [];
  let open: string | null = null;
  for (const line of text.split(/(?<=\n)/)) {
    const marker = BUILD_MARKER_LINE.exec(line);
    if (marker && drop(marker[1])) continue;
    const block = PACKAGE_BLOCK.exec(line);
    if (block) {
      const [, id, edge] = block;
      if (edge === 'start') {
        if (open) throw new CliError(`${file}: package block ${id} starts inside the open ${open} block`);
        open = id;
      } else {
        if (open !== id) throw new CliError(`${file}: package block ${id} ends without its start`);
        open = null;
      }
      if (!drop(id)) out.push(line);
      continue;
    }
    if (open && drop(open)) continue;
    out.push(line);
  }
  if (open) throw new CliError(`${file}: package block ${open} has no end`);
  return out.join('');
}

/** Removes the given words from `--` comment lines only. Returns the new text and how many lines changed. */
export function scrubSqlCommentLines(text: string, words: readonly string[]): { text: string; changed: number } {
  const res = words.map((w) => new RegExp(`[ \\t]*(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'));
  let changed = 0;
  const out = text.split(/(?<=\n)/).map((line) => {
    if (!/^\s*--/.test(line)) return line;
    let next = line;
    for (const re of res) next = next.replace(re, '');
    if (next !== line) changed += 1;
    return next;
  });
  return { text: out.join(''), changed };
}

export type ExportDeps = { env?: NodeJS.ProcessEnv; log?: (s: string) => void; confirm?: (q: string) => Promise<boolean> };

async function ttyConfirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

export async function exportSource(catalog: Catalog, product: ProductFile, args: Args, deps: ExportDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((s: string) => console.log(s));
  if (product.target.type !== 'source-export') throw new CliError(`${product.id} is not a source-export product`);
  const repo = catalog.root;
  if (g(repo, ['status', '--porcelain', '--untracked-files=no']).out) throw new CliError('The worktree has uncommitted changes. Commit first; an export is made from a commit.');
  const files = publicFiles(repo, catalog, product);
  fs.mkdirSync(appendoHome(env), { recursive: true });
  const stage = fs.mkdtempSync(path.join(appendoHome(env), 'export-stage-'));
  try {
    const terms = forbiddenTermsFor(catalog, product);
    const scrub = new Set(product.target.scrubSqlComments);
    for (const rel of scrub) if (!files.includes(rel)) throw new CliError(`scrubSqlComments: ${rel} is not in the public tree`);
    let scrubbed = 0;
    let blocked = 0;
    const leftOutPackages = packagesLeftOut(catalog, product);
    for (const rel of files) {
      const to = path.join(stage, rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (scrub.has(rel)) {
        const result = scrubSqlCommentLines(fs.readFileSync(path.join(repo, rel), 'utf8'), terms.map((t) => t.term));
        fs.writeFileSync(to, result.text);
        scrubbed += result.changed;
      } else if (PACKAGE_BLOCK_TEXT.test(rel)) {
        const body = fs.readFileSync(path.join(repo, rel), 'utf8');
        const kept = stripPackageBlocks(body, (id) => leftOutPackages.has(id), rel);
        fs.writeFileSync(to, kept);
        if (kept !== body) blocked += 1;
      } else fs.copyFileSync(path.join(repo, rel), to);
    }
    const { id, version, packages, engine } = product;
    fs.mkdirSync(path.join(stage, 'products'), { recursive: true });
    fs.writeFileSync(path.join(stage, 'products', `${id}.product.json`), `${JSON.stringify({ id, version, packages, engine, target: { type: 'source-export', repo: product.target.repo } }, null, 2)}\n`);
    const problems: string[] = [];
    const secrets = [...scanTree(stage), ...forbiddenExportPathHits(files)];
    if (secrets.length > 0) problems.push(`possible secrets (values not shown):\n${formatSecretHits(secrets)}`);
    const traces = scanForTraces(stage, terms);
    if (traces.length > 0) problems.push(`words of forbidden packages in the source:\n${formatTraceHits(traces)}`);
    if (product.target.build && args.flags['skip-build'] !== true) {
      const built = spawnSync('npm', ['run', product.target.build], { shell: process.platform === 'win32', cwd: repo, env: { ...env, NODE_OPTIONS: env.NODE_OPTIONS || '--max-old-space-size=8192', APPENDO_PRODUCT: product.id }, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
      if (built.status !== 0) problems.push(`npm run ${product.target.build} failed:\n${`${built.stdout}${built.stderr}`.slice(-1500)}`);
      else {
        const distTraces = scanForTraces(path.join(repo, 'dist'), terms);
        if (distTraces.length > 0) problems.push(`words of forbidden packages in the build output (dist):\n${formatTraceHits(distTraces)}`);
      }
    }
    log(`\n${product.id} → ${product.target.repo} (source-export)\n  ${files.length} files from the platform and ${product.packages.join(', ')}; forbidden: ${product.forbid.join(', ') || '-'}`);
    if (blocked > 0) log(`  package blocks of left-out packages removed from ${blocked} file(s)`);
    if (scrub.size > 0) log(`  ${scrubbed} comment line(s) neutralised in ${scrub.size} checksummed SQL file(s) (public copy only)`);
    if (problems.length > 0) {
      log(`\nStopped before anything was pushed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
      return 2;
    }
    if (args.flags.plan === true) {
      log('\n(plan only)');
      return 0;
    }
    if (args.flags.yes !== true && !(await (deps.confirm ?? ttyConfirm)(`Push a ${product.id} ${product.version} snapshot to ${product.target.repo}?`))) {
      log('Not confirmed; nothing pushed. (Add --yes when running without a terminal.)');
      return 1;
    }
    const work = path.join(appendoHome(env), 'export', product.id);
    const remote = exportRemote(product, env);
    if (!fs.existsSync(path.join(work, '.git'))) {
      fs.mkdirSync(work, { recursive: true });
      g(work, ['init', '-q', '-b', 'main']);
      g(work, ['remote', 'add', 'origin', remote]);
    }
    g(work, ['remote', 'set-url', 'origin', remote]);
    g(work, ['config', 'user.name', 'appendo release']);
    g(work, ['config', 'user.email', 'appendo-release@users.noreply.github.com']);
    if (g(work, ['fetch', '-q', 'origin', 'main'], true).ok) g(work, ['checkout', '-q', '-B', 'main', 'origin/main']);
    for (const name of fs.readdirSync(work)) if (name !== '.git') fs.rmSync(path.join(work, name), { recursive: true, force: true });
    fs.cpSync(stage, work, { recursive: true });
    g(work, ['add', '-A']);
    if (!g(work, ['status', '--porcelain']).out) {
      log(`  nothing changed since the last ${product.id} snapshot; nothing pushed`);
      return 0;
    }
    const prePush = [...scanStaged(work), ...scanTree(work)];
    if (prePush.length > 0) {
      log(`\nStopped before anything was pushed:\n  - possible secrets (values not shown):\n${formatSecretHits(prePush)}`);
      return 2;
    }
    g(work, ['commit', '-q', '-m', `${product.id} v${product.version}`]);
    g(work, ['push', '-q', 'origin', 'HEAD:main']);
    log(`  pushed snapshot ${g(work, ['rev-parse', '--short=12', 'HEAD']).out} (${product.id} v${product.version})`);
    return 0;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
