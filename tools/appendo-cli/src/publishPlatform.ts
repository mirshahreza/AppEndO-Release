import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findPublicExportContentLeaks,
  isExcludedPublicExportPath,
  isPublicExportLeakPath,
  materializeReleaseWorktree,
  PUBLIC_EXPORT_DEFAULT_REF,
  PUBLIC_EXPORT_REPO,
  sourceRevision,
} from './publicExport';
import { buildAgentKit } from '../../../scripts/release-cut/agentKit';
import { bundleDbRunner, bundleDbTask } from './artifact';
import { readSteps, validateSteps } from './schemaSteps';
import { CliError, GIT_MAX_BUFFER, readJsonFile, writeJsonFile } from './util';

const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PLATFORM_PACKAGE_NAME = '@appendo/platform';
export const PLATFORM_TARBALL_REPO = PUBLIC_EXPORT_REPO;

const HOST_DECLARATIONS = new Set(['host/appendo-host.d.ts', 'host/appendo-ui-host.d.ts']);

/** Only the host declaration files may mention the host import prefix. Nothing else may. */
export function allowPlatformPackageMarker(rel: string, marker: string): boolean {
  if (!HOST_DECLARATIONS.has(rel)) return false;
  return marker === 'appendo-host:' || marker === 'appendo-ui-host:';
}

export function nextPatchVersion(tags: readonly string[]): string {
  let best: [number, number, number] | null = null;
  for (const tag of tags) {
    const match = tag.trim().match(/^v(\d+)\.(\d+)\.(\d+)$/);
    if (!match) continue;
    const parts: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!best || parts[0] > best[0] || (parts[0] === best[0] && (parts[1] > best[1] || (parts[1] === best[1] && parts[2] > best[2])))) {
      best = parts;
    }
  }
  if (!best) return '0.0.1';
  return `${best[0]}.${best[1]}.${best[2] + 1}`;
}

export function latestTaggedVersion(tags: readonly string[]): string | null {
  let best: [number, number, number] | null = null;
  for (const tag of tags) {
    const match = tag.trim().match(/^v(\d+)\.(\d+)\.(\d+)$/);
    if (!match) continue;
    const parts: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!best || parts[0] > best[0] || (parts[0] === best[0] && (parts[1] > best[1] || (parts[1] === best[1] && parts[2] > best[2])))) {
      best = parts;
    }
  }
  return best ? best.join('.') : null;
}

/** The version the platform's own source carries, kept at the last published one. */
const SOURCE_VERSIONS_FILE = 'scripts/release-cut/releaseCutVersions.json';

export function readSourcePlatformVersion(root: string): string | null {
  const version = readJsonFile<{ platform?: string }>(path.join(root, SOURCE_VERSIONS_FILE), {}).platform?.trim();
  return version && /^\d+\.\d+\.\d+$/.test(version) ? version : null;
}

/**
 * One version line for the tarball, the public source and the platform itself: the next patch after both
 * the highest public tag and the number in the source. Package version ranges are checked against it.
 */
export function nextPlatformVersion(tags: readonly string[], sourceVersion: string | null): string {
  return nextPatchVersion(sourceVersion ? [...tags, `v${sourceVersion}`] : tags);
}

/** Writes the version into the tree's own version files; returns the files changed. */
export function stampPlatformVersion(root: string, version: string): string[] {
  const changed: string[] = [];
  const stamp = (rel: string, fields: Record<string, string>): void => {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) return;
    const current = readJsonFile<Record<string, unknown>>(file, {});
    if (Object.entries(fields).every(([key, value]) => current[key] === value)) return;
    writeJsonFile(file, { ...current, ...fields });
    changed.push(rel);
  };
  stamp(SOURCE_VERSIONS_FILE, { platform: version });
  stamp('public/release-info.json', { platformVersion: version, releaseTag: `release/v${version}` });
  return changed;
}

export function platformTarballName(version: string): string {
  return `appendo-platform-${version}.tgz`;
}

export function platformTarballUrl(version: string, repo = PLATFORM_TARBALL_REPO): string {
  return `https://github.com/${repo}/releases/download/v${version}/${platformTarballName(version)}`;
}

export function rewritePackageManifest(pkg: Record<string, unknown>, version: string, repo = PLATFORM_TARBALL_REPO): Record<string, unknown> {
  const url = platformTarballUrl(version, repo);
  const dependencies = { ...((pkg.dependencies as Record<string, string> | undefined) ?? {}) };
  for (const name of ['@appendo/sdk', '@appendo/ui', '@appendo/cli', '@appendo/platform']) delete dependencies[name];
  const devDependencies = { ...((pkg.devDependencies as Record<string, string> | undefined) ?? {}) };
  for (const name of ['@appendo/sdk', '@appendo/ui', '@appendo/cli']) delete devDependencies[name];
  devDependencies['@appendo/platform'] = url;
  const scripts = { ...((pkg.scripts as Record<string, string> | undefined) ?? {}) };
  scripts.build = 'appendo-platform build --package .';
  scripts.dev = 'appendo-platform dev --package .';
  scripts['check-platform-update'] = 'appendo-platform check-platform-update';
  scripts['update-platform'] = 'appendo-platform update-platform';
  return { ...pkg, dependencies, devDependencies, scripts };
}

export type ExistingRelease = { body: string; assets: { name: string }[] } | null;

export function decideReleaseUpload(existing: ExistingRelease, assetName: string, sha256: string): 'create' | 'skip' | 'conflict' {
  if (!existing) return 'create';
  const sameBody = existing.body.includes(`sha256:${sha256}`);
  const sameAsset = existing.assets.some((asset) => asset.name === assetName);
  if (sameBody && sameAsset) return 'skip';
  return 'conflict';
}

function copyTree(from: string, to: string): void {
  if (!fs.existsSync(from)) return;
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src);
      if (base === 'node_modules' || base === '.git') return false;
      const rel = path.relative(from, src).split(path.sep).join('/');
      if (!rel) return true;
      return !isExcludedPublicExportPath(rel);
    },
  });
}

/**
 * What `/api/ready` and About say of this build. The date is the commit's, not the clock's: packing one commit twice
 * gives the same tarball, so the published file can be compared with the one tried before.
 */
export function platformReleaseInfo(sourceRoot: string, version: string): Record<string, string> {
  const revision = sourceRevision(sourceRoot);
  const known = /^[0-9a-f]{40}$/.test(revision);
  const date = known ? spawnSync('git', ['-C', sourceRoot, 'show', '-s', '--format=%ct', revision], { encoding: 'utf8' }) : null;
  const seconds = date?.status === 0 ? Number(date.stdout.trim()) : 0;
  return {
    releaseTag: `release/v${version}`,
    platformVersion: version,
    buildDateUtc: seconds > 0 ? new Date(seconds * 1000).toISOString() : '',
    commitSha: known ? revision : '',
  };
}

export function stagePlatformPackage(sourceRoot: string, dest: string, version: string): void {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  copyTree(path.join(sourceRoot, 'dist'), path.join(dest, 'dist'));
  // The built copy still names the last release.
  fs.mkdirSync(path.join(dest, 'dist'), { recursive: true });
  writeJsonFile(path.join(dest, 'dist', 'release-info.json'), platformReleaseInfo(sourceRoot, version));
  // Registry defaults the server copies into a fresh workspace (resolvePlatformRegistryDefaultsRoot).
  copyTree(path.join(sourceRoot, 'src/config/platform-registry'), path.join(dest, 'config/platform-registry'));
  copyTree(path.join(sourceRoot, 'prisma'), path.join(dest, 'prisma'));
  copyTree(path.join(sourceRoot, 'sdk/sdk'), path.join(dest, 'sdk/sdk'));
  copyTree(path.join(sourceRoot, 'sdk/ui'), path.join(dest, 'sdk/ui'));
  copyTree(path.join(sourceRoot, 'sdk/cli'), path.join(dest, 'sdk/cli'));
  const binDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../platform-package/bin');
  fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });
  for (const name of ['appendo-platform.mjs', 'platform-update.mjs', 'agent-kit.mjs']) {
    fs.copyFileSync(path.join(binDir, name), path.join(dest, 'bin', name));
  }
  fs.chmodSync(path.join(dest, 'bin/appendo-platform.mjs'), 0o755);
  fs.mkdirSync(path.join(dest, 'host'), { recursive: true });
  fs.writeFileSync(path.join(dest, 'host/appendo-host.d.ts'), "declare module 'appendo-host:*' {\n  const mod: Record<string, unknown>;\n  export = mod;\n}\n");
  fs.writeFileSync(path.join(dest, 'host/appendo-ui-host.d.ts'), "declare module 'appendo-ui-host:*' {\n  const mod: Record<string, unknown>;\n  export = mod;\n}\n");
  fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify({
    name: PLATFORM_PACKAGE_NAME,
    version,
    description: 'Prebuilt AppEndO platform. Packages build against this tarball, not platform source.',
    type: 'module',
    bin: { 'appendo-platform': './bin/appendo-platform.mjs' },
    exports: {
      '.': './sdk/sdk/src/index.ts',
      './server': './sdk/sdk/src/serverHost.ts',
      './ui': './sdk/ui/src/index.ts',
    },
    dependencies: runtimeDependencies(sourceRoot),
  }, null, 2));
  assertPlatformPackageClean(dest);
}

/**
 * The database half of the tarball, the same pieces a deploy archive carries, so `appendo-platform db` can build a
 * platform database from nothing: db/baseline (control-plane baseline), db/changes and db/seeds with db/steps.json
 * (platform steps only: a package ships its own), db/appendo-db.cjs (the step runner) and
 * db/tasks/bootstrap-empty-database.cjs with its legacy guard.
 */
export async function stagePlatformDb(sourceRoot: string, dest: string, env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  const db = path.join(dest, 'db');
  const baseline = path.join(sourceRoot, 'changes', 'baseline', '0000_baseline.sql');
  if (!fs.existsSync(baseline)) throw new CliError(`The platform package needs the control-plane baseline: ${baseline} is missing.`);
  fs.mkdirSync(path.join(db, 'baseline'), { recursive: true });
  fs.copyFileSync(baseline, path.join(db, 'baseline', '0000_baseline.sql'));
  const all = [...readSteps(path.join(sourceRoot, 'changes'), 'change'), ...readSteps(path.join(sourceRoot, 'seeds'), 'seed')];
  const problems = validateSteps(all);
  if (problems.length > 0) throw new CliError(problems.join('\n'));
  const steps = all.filter((step) => step.packageId === 'platform');
  for (const step of steps) {
    const dir = step.kind === 'seed' ? 'seeds' : 'changes';
    fs.mkdirSync(path.join(db, dir), { recursive: true });
    fs.copyFileSync(path.join(sourceRoot, dir, step.fileName), path.join(db, dir, step.fileName));
  }
  fs.writeFileSync(path.join(db, 'steps.json'), `${JSON.stringify(steps, null, 2)}\n`);
  await bundleDbRunner(path.join(db, 'appendo-db.cjs'));
  await bundleDbTask(
    sourceRoot,
    path.join(sourceRoot, 'scripts', 'release-cut', 'bootstrap-empty-database.ts'),
    path.join(db, 'tasks', 'bootstrap-empty-database.cjs'),
    env,
  );
  fs.copyFileSync(path.join(TOOL_DIR, 'server', 'no-legacy-guard.cjs'), path.join(db, 'tasks', 'no-legacy-guard.cjs'));
  return steps.map((step) => step.fileName);
}

/**
 * The UI touchstone half of the tarball (#116): agent-kit/ (skill and standards that update-platform copies into the
 * package repo), bin/ui-check.mjs (the P0 check behind `appendo-platform ui-check` and `pack`) and
 * bin/content-check.mjs (the install-time check of operations and agents, run by `pack`). esbuild and
 * typescript stay imports: they are runtime dependencies of the tarball. Returns the number of kit files.
 */
export async function stagePlatformAgentKit(sourceRoot: string, dest: string, version: string): Promise<number> {
  const kit = buildAgentKit({ repoRoot: sourceRoot, outDir: path.join(dest, 'agent-kit'), version });
  const esbuild = await import('esbuild');
  for (const [script, bin] of [['package-ui-check.ts', 'ui-check.mjs'], ['package-content-check.ts', 'content-check.mjs']]) {
    await esbuild.build({
      entryPoints: [path.join(sourceRoot, 'scripts', script)],
      outfile: path.join(dest, 'bin', bin),
      absWorkingDir: sourceRoot,
      bundle: true,
      platform: 'node',
      format: 'esm',
      external: ['esbuild', 'typescript'],
      logLevel: 'silent',
    });
  }
  return kit.files.length;
}

function runtimeDependencies(sourceRoot: string): Record<string, string> {
  const fallback = { esbuild: '^0.28.2' };
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
    const deps: Record<string, string> = {};
    for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
      // Left out: `file:` shims, which exist only in this repo. An `npm:` alias is a registry package the server requires.
      if (!/^(npm:.+@)?[~^]?\d/.test(range) && range !== '*') continue;
      deps[name] = range;
    }
    if (!deps.esbuild) deps.esbuild = fallback.esbuild;
    return deps;
  } catch {
    return fallback;
  }
}

export function assertPlatformPackageClean(root: string): void {
  const leaks: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (isPublicExportLeakPath(rel)) {
        leaks.push(`${rel}: package path`);
        continue;
      }
      if (fs.statSync(abs).isDirectory()) {
        walk(abs);
        continue;
      }
      leaks.push(...findPublicExportContentLeaks(abs, rel, allowPlatformPackageMarker));
    }
  };
  walk(root);
  if (leaks.length > 0) {
    throw new CliError(`Platform package leak check failed:\n${leaks.slice(0, 50).join('\n')}`);
  }
}

/**
 * npm itself, without a shell. Under `npm run`, npm_execpath is npm's own CLI script, run with this node: on Windows a
 * bare `npm` is npm.cmd, which spawnSync cannot start without a shell (and a shell would split paths with spaces).
 */
export function npmSpawnArgs(args: readonly string[], env: NodeJS.ProcessEnv = process.env): [string, string[]] {
  const npmCli = env.npm_execpath?.trim();
  if (npmCli && /\.[cm]?js$/i.test(npmCli)) return [process.execPath, [npmCli, ...args]];
  return ['npm', [...args]];
}

export function packNpmTarball(stageDir: string, outDir: string): string {
  fs.mkdirSync(outDir, { recursive: true });
  const child = spawnSync(...npmSpawnArgs(['pack', '--ignore-scripts', '--pack-destination', outDir]), {
    cwd: stageDir,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (child.status !== 0) {
    throw new CliError(`npm pack failed: ${(child.stderr || child.stdout || '').trim().slice(-2000)}`);
  }
  const name = (child.stdout || '').trim().split('\n').filter(Boolean).pop();
  if (!name) throw new CliError('npm pack produced no tarball.');
  return path.join(outDir, name);
}

export function fileSha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export async function fetchReleaseTags(repo: string, token?: string): Promise<string[]> {
  const [owner, name] = repo.split('/');
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'appendo' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com/repos/${owner}/${name}/tags?per_page=100`, { headers });
  if (!response.ok) throw new CliError(`Could not read tags for ${repo} (${response.status}).`);
  const body = await response.json() as { name?: string }[];
  return body.map((tag) => tag.name ?? '').filter(Boolean);
}

function isTransientFetchError(error: unknown): boolean {
  const err = error as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  const text = `${err?.name ?? ''} ${err?.message ?? ''} ${err?.cause?.code ?? ''} ${err?.cause?.message ?? ''}`;
  return /fetch failed|UND_ERR_SOCKET|ECONNRESET|ETIMEDOUT|other side closed|socket/i.test(text);
}

/** One GitHub call. A dropped keep-alive socket is retried; HTTP error responses are not. */
export async function githubFetch(
  fetchImpl: typeof fetch,
  step: 'lookup' | 'create' | 'upload',
  url: string,
  init?: RequestInit,
): Promise<Response> {
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await fetchImpl(url, init);
    } catch (error) {
      last = error;
      if (attempt === 3 || !isTransientFetchError(error)) break;
      await new Promise((resolve) => setTimeout(resolve, attempt * 100));
    }
  }
  const message = last instanceof Error ? last.message : String(last);
  throw new CliError(`GitHub ${step} failed after 3 attempts: ${message}`);
}

async function githubFailure(label: string, response: Response): Promise<never> {
  const detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
  throw new CliError(detail ? `${label} ${detail}` : label);
}

export async function uploadPlatformRelease(options: {
  repo: string;
  version: string;
  tarball: string;
  commitSha: string;
  token: string;
  /** Branch in AppEndO-Release the tag is created on. The platform SHA stays in the release body. */
  targetBranch?: string;
  fetchImpl?: typeof fetch;
}): Promise<'created' | 'skipped'> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const [owner, name] = options.repo.split('/');
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${options.token}`,
    'user-agent': 'appendo',
    connection: 'close',
  };
  const tag = `v${options.version}`;
  const assetName = platformTarballName(options.version);
  const sha256 = fileSha256(options.tarball);
  const existingResponse = await githubFetch(
    fetchImpl,
    'lookup',
    `https://api.github.com/repos/${owner}/${name}/releases/tags/${tag}`,
    { headers },
  );
  if (existingResponse.status !== 404) {
    if (!existingResponse.ok) await githubFailure(`Could not read release ${tag} (${existingResponse.status}).`, existingResponse);
    const existing = await existingResponse.json() as { body?: string; assets?: { name: string }[] };
    const decision = decideReleaseUpload(
      { body: existing.body ?? '', assets: existing.assets ?? [] },
      assetName,
      sha256,
    );
    if (decision === 'skip') return 'skipped';
    throw new CliError(`Release ${tag} already exists with a different platform tarball. Nothing was uploaded.`);
  }
  const created = await githubFetch(fetchImpl, 'create', `https://api.github.com/repos/${owner}/${name}/releases`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({
      tag_name: tag,
      name: tag,
      target_commitish: options.targetBranch || 'main',
      body: `Prebuilt ${PLATFORM_PACKAGE_NAME} ${options.version}\n\nsource:${options.commitSha}\nsha256:${sha256}\n`,
    }),
  });
  if (!created.ok) await githubFailure(`Could not create release ${tag} (${created.status}).`, created);
  const release = await created.json() as { upload_url?: string };
  const uploadUrl = (release.upload_url ?? '').replace('{?name,label}', `?name=${encodeURIComponent(assetName)}`);
  const body = fs.readFileSync(options.tarball);
  const asset = await githubFetch(fetchImpl, 'upload', uploadUrl, {
    method: 'POST',
    headers: {
      ...headers,
      'content-type': 'application/gzip',
      'content-length': String(body.length),
    },
    body,
  });
  if (!asset.ok) await githubFailure(`Could not upload ${assetName} (${asset.status}).`, asset);
  return 'created';
}

export function buildWorktree(dir: string, env: NodeJS.ProcessEnv): void {
  if (fs.existsSync(path.join(dir, 'dist/server.cjs'))) return;
  const ci = spawnSync(...npmSpawnArgs(['ci', '--ignore-scripts', '--legacy-peer-deps'], env), { cwd: dir, env, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (ci.status !== 0) throw new CliError(`npm ci failed in the platform worktree: ${(ci.stderr || '').slice(-1500)}`);
  const build = spawnSync(...npmSpawnArgs(['run', 'build:app'], env), {
    cwd: dir,
    env: { ...env, NODE_OPTIONS: '--max-old-space-size=8192' },
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (build.status !== 0) throw new CliError(`Platform build failed: ${(build.stderr || build.stdout || '').slice(-1500)}`);
}

export { materializeReleaseWorktree, PUBLIC_EXPORT_DEFAULT_REF };
