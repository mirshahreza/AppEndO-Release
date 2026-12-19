import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * After a private-vertical git pull, install from the lockfile without a cold npm ci
 * when the previous release already has node_modules.
 * npm ci deletes node_modules first, so a hardlink seed is followed by
 * `npm install --no-audit --prefer-offline`. A cold tree uses `npm ci --prefer-offline`
 * against a shared npm cache. `npm ls --omit=dev` must succeed either way.
 */

export type CommandResult = { status: number | null; stdout: string; stderr: string };

export type CommandRunner = (cwd: string, command: string, args: string[]) => CommandResult;

export type ReleaseInstallRoot = {
  installRoot: string;
  lockfile: string;
};

export type NodeModulesPlan =
  | { action: 'skip'; reason: string }
  | {
      action: 'install';
      reason: string;
      installRoot: string;
      seed?: { from: string; to: string };
      installArgs: string[];
      verifyArgs: string[];
      cacheDir: string;
      lockSha256: string;
    };

const VERIFY_ARGS = ['ls', '--omit=dev'] as const;

export function resolveReleaseInstallRoot(deployRoot: string): ReleaseInstallRoot | null {
  const rootLock = path.join(deployRoot, 'package-lock.json');
  if (fs.existsSync(rootLock)) return { installRoot: deployRoot, lockfile: rootLock };
  const sourceLock = path.join(deployRoot, 'source', 'package-lock.json');
  if (fs.existsSync(sourceLock)) {
    return { installRoot: path.join(deployRoot, 'source'), lockfile: sourceLock };
  }
  return null;
}

export function sharedNpmCacheDir(deployRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.APPENDO_NPM_CACHE?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(path.dirname(path.resolve(deployRoot)), '.appendo-npm-cache');
}

export function hashLockfile(lockfile: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(lockfile)).digest('hex');
}

export function readInstalledLockSha(installRoot: string): string | null {
  const stampPath = path.join(installRoot, '.appendo-npm-lock.json');
  if (!fs.existsSync(stampPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(stampPath, 'utf8')) as { schema?: number; lockSha256?: string };
    if (parsed.schema !== 1 || typeof parsed.lockSha256 !== 'string') return null;
    return parsed.lockSha256;
  } catch {
    return null;
  }
}

export function writeInstalledLockSha(installRoot: string, lockSha256: string): void {
  fs.writeFileSync(
    path.join(installRoot, '.appendo-npm-lock.json'),
    `${JSON.stringify({ schema: 1, lockSha256 }, null, 2)}\n`,
    'utf8',
  );
}

/** Sibling release directories that already contain node_modules at the same relative path. */
export function findPreviousNodeModules(deployRoot: string, installRoot: string): string | null {
  const current = path.join(installRoot, 'node_modules');
  if (fs.existsSync(current)) return null;
  const parent = path.dirname(path.resolve(deployRoot));
  const rel = path.relative(path.resolve(deployRoot), current);
  let best: { dir: string; mtimeMs: number } | null = null;
  let names: string[] = [];
  try {
    names = fs.readdirSync(parent);
  } catch {
    return null;
  }
  for (const name of names) {
    if (name.startsWith('.')) continue;
    const sibling = path.join(parent, name);
    if (path.resolve(sibling) === path.resolve(deployRoot)) continue;
    const looksLikeRelease = fs.existsSync(path.join(sibling, 'MANIFEST.json'))
      || fs.existsSync(path.join(sibling, 'package-lock.json'))
      || fs.existsSync(path.join(sibling, 'source', 'package-lock.json'));
    if (!looksLikeRelease) continue;
    const candidate = path.join(sibling, rel);
    try {
      const stat = fs.statSync(candidate);
      if (!stat.isDirectory()) continue;
      if (!best || stat.mtimeMs > best.mtimeMs) best = { dir: candidate, mtimeMs: stat.mtimeMs };
    } catch {
      continue;
    }
  }
  return best?.dir ?? null;
}

export function planReleaseNodeModules(input: {
  installRoot: string;
  lockSha256: string;
  installedLockSha256: string | null;
  hasNodeModules: boolean;
  previousNodeModules: string | null;
  cacheDir: string;
}): NodeModulesPlan {
  if (input.hasNodeModules && input.installedLockSha256 === input.lockSha256) {
    return { action: 'skip', reason: 'node_modules matches package-lock.json' };
  }
  const verifyArgs = [...VERIFY_ARGS];
  const cacheArgs = ['--cache', input.cacheDir];
  if (input.hasNodeModules || input.previousNodeModules) {
    const seed = !input.hasNodeModules && input.previousNodeModules
      ? { from: input.previousNodeModules, to: path.join(input.installRoot, 'node_modules') }
      : undefined;
    return {
      action: 'install',
      reason: seed
        ? 'seeded node_modules from the previous release with hardlinks'
        : 'lockfile changed; updating the existing node_modules',
      installRoot: input.installRoot,
      seed,
      installArgs: ['install', '--no-audit', '--prefer-offline', ...cacheArgs],
      verifyArgs,
      cacheDir: input.cacheDir,
      lockSha256: input.lockSha256,
    };
  }
  return {
    action: 'install',
    reason: 'no previous node_modules; npm ci --prefer-offline',
    installRoot: input.installRoot,
    installArgs: ['ci', '--prefer-offline', ...cacheArgs],
    verifyArgs,
    cacheDir: input.cacheDir,
    lockSha256: input.lockSha256,
  };
}

function defaultRunCommand(cwd: string, command: string, args: string[]): CommandResult {
  const bin = command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command;
  const child = spawnSync(bin, args, {
    cwd,
    encoding: 'utf8',
    shell: false,
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: child.status,
    stdout: child.stdout ?? '',
    stderr: `${child.stderr ?? ''}${child.error ? child.error.message : ''}`,
  };
}

function requireCommand(result: CommandResult, command: string, args: string[]): void {
  if (result.status === 0) return;
  const tail = `${result.stderr}\n${result.stdout}`.trim().slice(-2000);
  throw new Error(`${command} ${args.join(' ')} failed: ${tail}`);
}

/** node dist/server.cjs resolves packages from the deploy root, even when npm runs in source/. */
export function linkDeployRootNodeModules(deployRoot: string, installRoot: string): void {
  if (path.resolve(deployRoot) === path.resolve(installRoot)) return;
  const target = path.join(installRoot, 'node_modules');
  if (!fs.existsSync(target)) return;
  const link = path.join(deployRoot, 'node_modules');
  if (fs.existsSync(link)) {
    const stat = fs.lstatSync(link);
    if (!stat.isSymbolicLink()) return;
    fs.rmSync(link);
  }
  fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

export function installReleaseNodeModules(options: {
  deployRoot: string;
  env?: NodeJS.ProcessEnv;
  runCommand?: CommandRunner;
}): { action: 'skip' | 'installed'; reason: string } {
  const resolved = resolveReleaseInstallRoot(options.deployRoot);
  if (!resolved) return { action: 'skip', reason: 'no package-lock.json' };
  const env = options.env ?? process.env;
  const runCommand = options.runCommand ?? defaultRunCommand;
  const lockSha256 = hashLockfile(resolved.lockfile);
  const nodeModules = path.join(resolved.installRoot, 'node_modules');
  const plan = planReleaseNodeModules({
    installRoot: resolved.installRoot,
    lockSha256,
    installedLockSha256: readInstalledLockSha(resolved.installRoot),
    hasNodeModules: fs.existsSync(nodeModules),
    previousNodeModules: findPreviousNodeModules(options.deployRoot, resolved.installRoot),
    cacheDir: sharedNpmCacheDir(options.deployRoot, env),
  });
  if (plan.action === 'skip') {
    linkDeployRootNodeModules(options.deployRoot, resolved.installRoot);
    console.log(`[deploy:pull] ${plan.reason}`);
    return plan;
  }
  if (plan.seed) {
    fs.mkdirSync(path.dirname(plan.seed.to), { recursive: true });
    const seeded = runCommand(resolved.installRoot, 'cp', ['-al', plan.seed.from, plan.seed.to]);
    requireCommand(seeded, 'cp', ['-al', plan.seed.from, plan.seed.to]);
  }
  fs.mkdirSync(plan.cacheDir, { recursive: true });
  const lockBefore = fs.readFileSync(resolved.lockfile);
  const installed = runCommand(resolved.installRoot, 'npm', plan.installArgs);
  requireCommand(installed, 'npm', plan.installArgs);
  const lockAfter = fs.readFileSync(resolved.lockfile);
  if (!lockAfter.equals(lockBefore)) {
    fs.writeFileSync(resolved.lockfile, lockBefore);
    throw new Error('npm rewrote package-lock.json. The install must match the published lockfile.');
  }
  const pruned = runCommand(resolved.installRoot, 'npm', ['prune']);
  requireCommand(pruned, 'npm', ['prune']);
  const verified = runCommand(resolved.installRoot, 'npm', plan.verifyArgs);
  requireCommand(verified, 'npm', plan.verifyArgs);
  writeInstalledLockSha(resolved.installRoot, plan.lockSha256);
  linkDeployRootNodeModules(options.deployRoot, resolved.installRoot);
  console.log(`[deploy:pull] ${plan.reason}`);
  return { action: 'installed', reason: plan.reason };
}
