import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatTraceHits, scanForTraces } from './guards';
import { forbiddenTermsFor, packageOrder, requireProduct, type Catalog, type ProductFile } from './products';
import { minimumChanges, readSteps, stepsForProduct, validateSteps } from './schemaSteps';
import { formatSecretHits, scanTree } from './secretScan';
import { CliError, git, readJsonFile, writeJsonFile } from './util';
import { signRelease } from './releaseSignature';
import { prepareBuildSource } from './buildSource';
import { stageRepoFiles, stageWorkspaceSync, trackedFiles } from './workspaceSync';
import { writeMaintenancePage } from './maintenancePage';

export type ArtifactInfo = {
  product: string;
  version: string;
  commit: string;
  packages: { id: string; version: string }[];
  minimumChanges: Record<string, string>;
  knownContractSteps: string[];
  builtAt: string;
  hash: string;
};

/** Files under `release-state/<product>.json`: content hashes at the last build, to know what changed. */
export type ReleaseState = { product: string; version: string; platformHash: string; packages: Record<string, { version: string; hash: string }> };

/** The tool's own folder: the db runner and the server script come from the tool, not from the product repo. */
const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const bumpPatch = (v: string) => {
  const [a, b, c] = v.split('.').map(Number);
  return `${a}.${b}.${c + 1}`;
};

/** Hash of the tracked files matching globs (git blob ids, so it is content-only; dates play no part). */
export function trackedHash(repo: string, include: (rel: string) => boolean): string {
  const out = spawnSync('git', ['ls-files', '-s'], { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).stdout;
  const h = createHash('sha256');
  for (const line of out.split('\n')) {
    const m = /^\d+ ([0-9a-f]+) \d\t(.+)$/.exec(line);
    if (m && include(m[2])) h.update(`${m[2]}\0${m[1]}\n`);
  }
  return h.digest('hex');
}

export type VersionPlan = { productVersion: string; packages: Record<string, { from: string; to: string; hash: string }>; platformHash: string; changed: boolean };

/**
 * The only place versions go up. A package whose content changed bumps its own patch version; the
 * product bumps once when anything in it (platform or its packages) changed. Same content = same version,
 * so a db run and an app run of one release never bump twice.
 */
export function planVersions(catalog: Catalog, product: ProductFile, state: ReleaseState | null, hashes: { platform: string; packages: Record<string, string> }): VersionPlan {
  const packages: VersionPlan['packages'] = {};
  let changed = !state || state.platformHash !== hashes.platform;
  for (const id of product.packages) {
    const current = catalog.packages.get(id)!.version;
    const prev = state?.packages[id];
    const pkgChanged = !prev || prev.hash !== hashes.packages[id];
    packages[id] = { from: current, to: pkgChanged && prev ? bumpPatch(current) : current, hash: hashes.packages[id] };
    if (pkgChanged) changed = true;
  }
  const productVersion = state && changed ? bumpPatch(product.version) : product.version;
  return { productVersion, packages, platformHash: hashes.platform, changed };
}

const globRe = (g: string) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}$`);

export function contentHashes(repo: string, catalog: Catalog, product: ProductFile): { platform: string; packages: Record<string, string> } {
  const owned = [...catalog.packages.values()].flatMap((p) => p.sources.map(globRe));
  const packages: Record<string, string> = {};
  for (const id of product.packages) {
    const res = [...(catalog.packages.get(id)!.sources.map(globRe)), globRe(`packages/${id}/**`)];
    packages[id] = trackedHash(repo, (rel) => res.some((r) => r.test(rel)));
  }
  const platform = trackedHash(repo, (rel) => !rel.startsWith('packages/') && !rel.startsWith('products/') && !rel.startsWith('release-state/') && !owned.some((r) => r.test(rel)));
  return { platform, packages };
}

/** Deterministic hash of a folder (names + bytes, sorted). */
export function treeHash(dir: string): string {
  const h = createHash('sha256');
  const walk = (rel: string) => {
    for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const st = fs.lstatSync(path.join(dir, r));
      if (st.isDirectory()) walk(r);
      else if (st.isFile()) h.update(`${r}\0`).update(fs.readFileSync(path.join(dir, r))).update('\0');
    }
  };
  walk('');
  return h.digest('hex');
}

const copy = (from: string, to: string) => {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, dereference: true });
  return true;
};

export type BuildOptions = {
  repo: string;
  catalog: Catalog;
  productId: string;
  outDir: string;
  /** Write bumped versions + release-state, commit and tag `<product>/v<version>` (skipped in a plan). */
  commit: boolean;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
};

export type BuildResult = { info: ArtifactInfo; stageDir: string; archive: string; versions: VersionPlan };

/** Env for every child the release runs: the legacy source's credentials never reach it. */
export function releaseChildEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const next = { ...env };
  for (const key of Object.keys(next)) if (/^LEGACY_|MEMBERSV2/i.test(key)) delete next[key];
  return next;
}

function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawnSync(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (child.status !== 0) throw new CliError(`${cmd} ${args.join(' ')} failed:\n${`${child.stdout}${child.stderr}`.slice(-3000)}`);
}

/**
 * A snapshot build ships no other product's name: npm scripts that name one are dropped from the app's package.json
 * (dependencies stay, so package-lock.json still matches for `npm ci`), and source maps (they embed the sources) are left out.
 */
export function stripForeignNames(stage: string, terms: readonly string[]): void {
  const pkgPath = path.join(stage, 'app', 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = readJsonFile<{ scripts?: Record<string, string> }>(pkgPath, {});
    const hit = (s: string) => terms.some((t) => s.toLowerCase().includes(t.toLowerCase()));
    if (pkg.scripts) for (const [k, v] of Object.entries(pkg.scripts)) if (hit(k) || hit(v)) delete pkg.scripts[k];
    writeJsonFile(pkgPath, pkg);
  }
  const dist = path.join(stage, 'app', 'dist');
  const walk = (d: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith('.map')) fs.rmSync(f);
    }
  };
  walk(dist);
}

/**
 * GNU tar for the reproducible archive. Windows' own tar.exe (bsdtar) has no --sort/--mtime, so on Windows this
 * uses the GNU tar of Git for Windows (APPENDO_TAR overrides), with its usr/bin on PATH for gzip and --force-local
 * so "C:\\..." is not read as a remote host.
 */
export function gnuTar(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = fs.existsSync): { cmd: string; args: string[]; env: NodeJS.ProcessEnv } {
  if (platform !== 'win32') return { cmd: env.APPENDO_TAR || 'tar', args: [], env };
  const p = path.win32;
  const candidates: string[] = [];
  if (env.APPENDO_TAR) candidates.push(env.APPENDO_TAR);
  const exec = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  // <git>/mingw64/libexec/git-core -> <git>/usr/bin/tar.exe
  if (exec.status === 0 && exec.stdout.trim()) candidates.push(p.resolve(exec.stdout.trim(), '..', '..', '..', 'usr', 'bin', 'tar.exe'));
  for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && p.join(env.LOCALAPPDATA, 'Programs')]) {
    if (base) candidates.push(p.join(base, 'Git', 'usr', 'bin', 'tar.exe'));
  }
  const found = candidates.find((c) => exists(c));
  if (!found) throw new CliError('GNU tar not found. Install Git for Windows or set APPENDO_TAR to a GNU tar.exe (Windows tar.exe has no --sort).');
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  return { cmd: found, args: ['--force-local'], env: { ...env, [pathKey]: `${p.dirname(found)}${p.delimiter}${env[pathKey] ?? ''}` } };
}

function runPlain(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawnSync(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (child.status !== 0) throw new CliError(`${cmd} ${args.join(' ')} failed:\n${`${child.stdout ?? ''}${child.stderr ?? ''}${child.error ? child.error.message : ''}`.slice(-3000)}`);
}

/**
 * Build one archive: app (composition build of the product's packages + package zips), prebuilt db steps
 * and seeds with their runner, the server script, and appendo-artifact.json. One archive serves both the
 * db part and the app part, and both the git and the ssh path.
 */
export async function buildArtifact(o: BuildOptions): Promise<BuildResult> {
  const log = o.log ?? (() => undefined);
  const product = requireProduct(o.catalog, o.productId);
  // Like the old Built-tree build: the product profile strips other products' marked blocks (app, server bundle, packs).
  const env: NodeJS.ProcessEnv = { ...releaseChildEnv(o.env ?? process.env), APPENDO_PRODUCT: product.id, APPENDO_BUILD_PROFILE: product.id };
  if (product.target.type === 'source-export') throw new CliError(`${product.id} is a source-export product; it has no app archive.`);
  const statePath = path.join(o.repo, 'release-state', `${product.id}.json`);
  const state = readJsonFile<ReleaseState | null>(statePath, null);
  const versions = planVersions(o.catalog, product, state, contentHashes(o.repo, o.catalog, product));
  const order = packageOrder(o.catalog, product.packages);

  const allSteps = [...readSteps(path.join(o.repo, 'changes'), 'change'), ...readSteps(path.join(o.repo, 'seeds'), 'seed')];
  const problems = validateSteps(allSteps);
  if (problems.length > 0) throw new CliError(problems.join('\n'));
  const steps = stepsForProduct(allSteps, order, [...o.catalog.packages.keys()]);

  log(`build ${product.id} ${versions.productVersion} (packages ${order.join(', ')})`);
  const src = prepareBuildSource(o.repo, product, o.env ?? process.env);
  if (src.snapshot) log(`building in a ${product.sourceSnapshot} source snapshot: ${src.root} (${src.tracked.length} files)`);
  // Vite runs out of memory with Node's default heap (`npm run build` uses 8 GB too); a larger heap already set is kept.
  const heap = /--max-old-space-size=\d+/.test(env.NODE_OPTIONS ?? '') ? env.NODE_OPTIONS : `${env.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim();
  run('npm', ['run', 'build:app'], src.root, { ...env, NODE_OPTIONS: heap, APPENDO_PRODUCT: product.id, APPENDO_VERSION: versions.productVersion });
  const stage = fs.mkdtempSync(path.join(o.outDir, `.stage-${product.id}-`));
  copy(path.join(src.root, 'dist'), path.join(stage, 'app', 'dist'));
  for (const f of ['package.json', 'package-lock.json']) copy(path.join(o.repo, f), path.join(stage, 'app', f));
  // /api/ready identity: this build's version, commit and date, not the tracked file from the last release cut (it said v0.0.47 on 0.0.52).
  const trackedInfo = readJsonFile<Record<string, string>>(path.join(src.root, 'public', 'release-info.json'), {});
  const releaseInfo = {
    ...trackedInfo,
    releaseTag: `release/v${versions.productVersion}`,
    platformVersion: versions.productVersion,
    verticalProductPackageVersion: versions.packages['private-vertical']?.to ?? trackedInfo.verticalProductPackageVersion ?? '',
    buildDateUtc: new Date().toISOString(),
    commitSha: git(o.repo, ['rev-parse', 'HEAD']).trim(),
  };
  for (const dir of ['public', 'dist']) writeJsonFile(path.join(stage, 'app', dir, 'release-info.json'), releaseInfo);
  if (src.snapshot) stripForeignNames(stage, forbiddenTermsFor(o.catalog, product).map((t) => t.term));
  writeJsonFile(path.join(stage, 'app', 'products', `${product.id}.product.json`), { ...product, version: versions.productVersion, server: undefined, target: undefined, forbid: undefined });
  for (const id of order) {
    const m = o.catalog.packages.get(id)!;
    writeJsonFile(path.join(stage, 'app', 'packages', id, 'package.appendo.json'), { ...m, version: versions.packages[id]?.to ?? m.version });
    if (m.pack && m.zip) {
      run('npm', ['run', m.pack], src.root, env);
      const re = globRe(m.zip);
      const zips = spawnSync('git', ['ls-files', '--others', '--cached', '--exclude-standard', '-z'], { cwd: src.root, encoding: 'utf8' }).stdout?.split('\0') ?? [];
      const found = [...zips, ...listFiles(src.root, path.dirname(m.zip.split('*')[0]))].filter((rel) => re.test(rel));
      if (found.length === 0) throw new CliError(`npm run ${m.pack} left no file matching ${m.zip}`);
      for (const rel of [...new Set(found)].sort().slice(-1)) copy(path.join(src.root, rel), path.join(stage, 'app', 'packages', id, path.basename(rel)));
    }
  }
  for (const s of steps) copy(path.join(o.repo, s.kind === 'seed' ? 'seeds' : 'changes', s.fileName), path.join(stage, 'db', s.kind === 'seed' ? 'seeds' : 'changes', s.fileName));
  writeJsonFile(path.join(stage, 'db', 'steps.json'), steps);
  await bundleDbRunner(path.join(stage, 'db', 'appendo-db.cjs'));
  const serverSrc = path.join(TOOL_DIR, 'server');
  for (const f of ['appendo-server.sh', 'nginx-maintenance.conf', 'nginx-api-exposure-http.conf', 'nginx-api-exposure.conf', 'default-data-source.cjs']) copy(path.join(serverSrc, f), path.join(stage, 'server', f));
  writeMaintenancePage(path.join(stage, 'server', 'maintenance.html'), src.root);
  fs.chmodSync(path.join(stage, 'server', 'appendo-server.sh'), 0o755);
  const synced = stageWorkspaceSync(src.root, product.workspaceSync, path.join(stage, 'workspace-sync'), src.tracked);
  await stageReleaseExtras(src.root, product, stage, env, log, src.tracked);
  if (synced.length > 0) log(`workspace files for the server: ${synced.length}`);

  const traces = scanForTraces(stage, forbiddenTermsFor(o.catalog, product), { skipDirs: ['db'] });
  if (traces.length > 0) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw new CliError(`${product.id} build contains forbidden packages:\n${formatTraceHits(traces)}`);
  }
  const secrets = [
    ...scanTree(path.join(stage, 'app')).filter((h) => !h.file.startsWith('dist/assets/')).map((h) => ({ ...h, file: `app/${h.file}` })),
    ...(fs.existsSync(path.join(stage, 'db')) ? scanTree(path.join(stage, 'db')).map((h) => ({ ...h, file: `db/${h.file}` })) : []),
  ].filter((h) => h.file !== 'db/appendo-db.cjs');
  if (secrets.length > 0) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw new CliError(`${product.id} build contains secrets:\n${formatSecretHits(secrets)}`);
  }

  const commit = git(o.repo, ['rev-parse', '--short=12', 'HEAD']);
  const info: Omit<ArtifactInfo, 'hash' | 'builtAt'> = {
    product: product.id,
    version: versions.productVersion,
    commit,
    packages: order.map((id) => ({ id, version: versions.packages[id]?.to ?? o.catalog.packages.get(id)!.version })),
    minimumChanges: minimumChanges(steps, order),
    knownContractSteps: steps.filter((s) => s.contract).map((s) => s.id),
  };
  writeJsonFile(path.join(stage, 'appendo-artifact.json'), { ...info, hash: '', builtAt: '' });
  const hash = treeHash(stage);
  const full: ArtifactInfo = { ...info, hash, builtAt: new Date().toISOString() };
  writeJsonFile(path.join(stage, 'appendo-artifact.json'), full);
  fs.copyFileSync(path.join(stage, 'appendo-artifact.json'), path.join(stage, 'app', 'appendo-artifact.json'));
  log(signRelease(stage, hash, o.env ?? process.env)
    ? 'release signed'
    : 'WARNING: this release is not signed (no release key on this machine: appendo release-key new)');
  const archive = path.join(o.outDir, `${product.id}-${full.version}-${hash.slice(0, 12)}.tar.gz`);
  const tar = gnuTar(env);
  runPlain(tar.cmd, [...tar.args, '--sort=name', '--owner=0', '--group=0', '--mtime=@0', '-czf', archive, '-C', stage, '.'], o.repo, tar.env);
  const finalStage = path.join(o.outDir, `${product.id}-${full.version}-${hash.slice(0, 12)}`);
  fs.rmSync(finalStage, { recursive: true, force: true });
  fs.renameSync(stage, finalStage);

  if (o.commit && versions.changed) {
    for (const [id, v] of Object.entries(versions.packages)) {
      const file = path.join(o.repo, 'packages', id, 'package.appendo.json');
      writeJsonFile(file, { ...readJsonFile<Record<string, unknown>>(file, {}), version: v.to });
    }
    const productPath = path.join(o.repo, 'products', `${product.id}.product.json`);
    writeJsonFile(productPath, { ...readJsonFile<Record<string, unknown>>(productPath, {}), version: full.version });
    // Hashes come from the index (git blob ids): stage the bumped manifests first, so the recorded hash is the committed one.
    git(o.repo, ['add', 'packages', 'products']);
    const after = contentHashes(o.repo, o.catalog, product);
    writeJsonFile(statePath, {
      product: product.id,
      version: full.version,
      platformHash: after.platform,
      packages: Object.fromEntries(Object.entries(versions.packages).map(([id, v]) => [id, { version: v.to, hash: after.packages[id] }])),
    } satisfies ReleaseState);
    git(o.repo, ['add', 'packages', 'products', 'release-state']);
    git(o.repo, ['commit', '-q', '-m', `release(${product.id}): v${full.version} [skip ci]`]);
    git(o.repo, ['tag', '-f', `${product.id}/v${full.version}`]);
  }
  log(`archive ${path.basename(archive)}`);
  return { info: full, stageDir: finalStage, archive, versions };
}

function listFiles(root: string, rel: string): string[] {
  const out: string[] = [];
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = rel && rel !== '.' ? `${rel}/${e.name}` : e.name;
    if (e.isFile()) out.push(r);
  }
  return out;
}

/**
 * What the old deploy-release.sh got from the Built tree, declared in the product file: app files (e.g. the vertical SQL the
 * app installs), the precompiled package UI overlay, and opt-in db tasks bundled for the db part.
 */
export async function stageReleaseExtras(repo: string, product: ProductFile, stage: string, env: NodeJS.ProcessEnv, log: (s: string) => void = () => undefined, tracked: readonly string[] = trackedFiles(repo)): Promise<void> {
  const appFiles = stageRepoFiles(repo, product.appFiles, path.join(stage, 'app'), tracked);
  if (appFiles.length > 0) log(`app files: ${appFiles.length}`);
  if (product.packageOverlay) {
    // Precompiled package UI (the server never runs esbuild); merged into packages-storage by appendo-server.sh.
    // Package UI imports client libs from packages-storage/libs, like the old Built-tree build.
    if (!fs.existsSync(path.join(repo, 'packages-storage', 'libs', 'node_modules'))) {
      throw new CliError('packages-storage/libs/node_modules is missing; install the package client libraries in this checkout (npm ci in packages-storage/libs) before building the release.');
    }
    runNode(['--import', 'tsx', path.join(repo, product.packageOverlay.build), path.join(stage, 'app', product.packageOverlay.dir), repo], repo, env);
  }
  if (product.dbTasks.length > 0) {
    const tasks = [];
    for (const t of product.dbTasks) {
      const file = `${path.basename(t.entry).replace(/\.[cm]?[jt]sx?$/, '')}.cjs`;
      await bundleDbTask(repo, path.join(repo, t.entry), path.join(stage, 'db', 'tasks', file), env);
      tasks.push({ id: t.id, file, optIn: t.optIn });
    }
    copy(path.join(TOOL_DIR, 'server', 'no-legacy-guard.cjs'), path.join(stage, 'db', 'tasks', 'no-legacy-guard.cjs'));
    writeJsonFile(path.join(stage, 'db', 'tasks', 'tasks.json'), tasks);
    // The empty-database bootstrap task runs the control-plane baseline first.
    const baseline = path.join(repo, 'changes', 'baseline', '0000_baseline.sql');
    if (fs.existsSync(baseline)) copy(baseline, path.join(stage, 'db', 'baseline', '0000_baseline.sql'));
  }
}

/** node itself (no shell: its path may have spaces on Windows). */
function runNode(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawnSync(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (child.status !== 0) throw new CliError(`node ${args.join(' ')} failed:\n${`${child.stdout}${child.stderr}`.slice(-3000)}`);
}

/** A db task (e.g. vertical:db-objects) bundled the way the server bundle is (same import.meta rewrite and shims). */
export async function bundleDbTask(repo: string, entry: string, outfile: string, env: NodeJS.ProcessEnv): Promise<void> {
  const esbuild = await import('esbuild');
  const { createServerBundleSourcePlugin } = await import('../../../scripts/server-bundle-import-meta');
  const shims = path.join(repo, 'scripts', 'server-bundle-shims');
  const cwd = process.cwd();
  process.chdir(repo); // import.meta paths are written relative to the repo root (the release app dir at run time)
  try {
    await esbuild.build({
      entryPoints: [entry],
      outfile,
      // The esbuild service keeps the cwd it started in; without this, source comments point into the operator's home.
      absWorkingDir: repo,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      packages: 'external',
      logLevel: 'silent',
      plugins: [createServerBundleSourcePlugin(env)],
      alias: {
        '@heroui/react': path.join(shims, 'heroui-react.cjs'),
        '@heroui/styles': path.join(shims, 'heroui-react.cjs'),
        'react-router-dom': path.join(shims, 'react-router-dom.cjs'),
      },
      loader: { '.css': 'empty', '.png': 'file', '.jpg': 'file', '.jpeg': 'file', '.gif': 'file', '.webp': 'file', '.svg': 'file' },
      define: { 'import.meta.env.PROD': 'true', 'import.meta.env.DEV': 'false' },
    });
  } finally {
    process.chdir(cwd);
  }
}

export async function bundleDbRunner(outfile: string): Promise<void> {
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(TOOL_DIR, 'server', 'dbRunner.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    logLevel: 'silent',
  });
}
