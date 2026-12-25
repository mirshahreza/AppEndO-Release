import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { precompressDistAssets, precompressFastRequested } from '../precompress-dist-assets';

/**
 * P6 client build reuse. Vite runs only when UI inputs change or --force-ui-build is set.
 * The previous dist, including precompressed .gz/.br siblings, is kept when the hash matches.
 */

const COMPRESSIBLE_EXTENSIONS = new Set(['.js', '.css', '.svg', '.json']);
const PRECOMPRESS_MIN_BYTES = 1024;

/** Files this build rewrites. They follow the sources that are hashed, so they are not inputs. */
const GENERATED_PUBLIC_RELS = new Set([
  'public/legal/assets-attribution.json',
  'public/assets/appendo/brand/favicon.ico',
  'public/assets/appendo/brand/pwa-64x64.png',
  'public/assets/appendo/brand/pwa-192x192.png',
  'public/assets/appendo/brand/pwa-512x512.png',
  'public/assets/appendo/brand/maskable-icon-512x512.png',
  'public/assets/appendo/brand/apple-touch-icon-180x180.png',
  'public/assets/private-vertical/brand/favicon-32.png',
  'public/assets/private-vertical/brand/favicon.ico',
  'public/assets/private-vertical/brand/pwa-64x64.png',
  'public/assets/private-vertical/brand/pwa-192x192.png',
  'public/assets/private-vertical/brand/pwa-512x512.png',
  'public/assets/private-vertical/brand/maskable-icon-512x512.png',
  'public/assets/private-vertical/brand/apple-touch-icon-180x180.png',
]);

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  'coverage',
  'generated',
  '__tests__',
  '__mocks__',
]);

export type PlatformUiBuildStamp = {
  schema: 1;
  hash: string;
  /** How the `.br` / `.gz` files next to the client chunks were made. Absent: unknown. */
  precompress?: 'fast' | 'full';
};

export type PlatformUiBuildDecision = {
  action: 'reuse' | 'rebuild';
  reason: string;
};

export function platformUiBuildForceRequested(argv: readonly string[], env: NodeJS.ProcessEnv): boolean {
  return argv.includes('--force-ui-build') || env.APPENDO_FORCE_UI_BUILD === '1';
}

export function platformUiBuildStampPath(repoRoot: string): string {
  return path.join(repoRoot, 'runtime', 'platform-ui-build.json');
}

function toPosix(rel: string): string {
  return rel.split(path.sep).join('/');
}

function isTestFile(rel: string): boolean {
  return rel.endsWith('.test.ts') || rel.endsWith('.test.tsx') || rel.endsWith('.spec.ts') || rel.endsWith('.spec.tsx');
}

function walkFiles(dir: string, repoRoot: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      walkFiles(abs, repoRoot, out);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = toPosix(path.relative(repoRoot, abs));
    if (isTestFile(rel) || GENERATED_PUBLIC_RELS.has(rel)) continue;
    out.push(rel);
  }
}

/** UI sources, Vite config, and the lockfile. Server-only trees are not part of the client graph. */
export function listPlatformUiInputRels(repoRoot: string): string[] {
  const rels: string[] = [];
  const files = [
    'package-lock.json',
    'vite.config.ts',
    'tsconfig.json',
    'index.html',
    'scripts/precompress-dist-assets.ts',
    'scripts/codegen-assets-attribution.ts',
    'src/shared/lib/assetsAttribution.ts',
  ];
  for (const rel of files) {
    if (fs.existsSync(path.join(repoRoot, rel)) && fs.statSync(path.join(repoRoot, rel)).isFile()) {
      rels.push(rel);
    }
  }
  walkFiles(path.join(repoRoot, 'scripts', 'vite'), repoRoot, rels);
  walkFiles(path.join(repoRoot, 'public'), repoRoot, rels);
  const srcDir = path.join(repoRoot, 'src');
  if (fs.existsSync(srcDir)) {
    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) {
        if (entry.isFile()) {
          const rel = `src/${entry.name}`;
          if (!isTestFile(rel)) rels.push(rel);
        }
        continue;
      }
      if (entry.name === 'server' || SKIP_DIR_NAMES.has(entry.name)) continue;
      walkFiles(path.join(srcDir, entry.name), repoRoot, rels);
    }
  }
  return [...new Set(rels)].sort();
}

export function hashPlatformUiInputs(repoRoot: string, rels: readonly string[] = listPlatformUiInputRels(repoRoot)): string {
  const hash = crypto.createHash('sha256');
  for (const rel of rels) {
    const abs = path.join(repoRoot, ...rel.split('/'));
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(abs));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function readPlatformUiBuildStamp(repoRoot: string): PlatformUiBuildStamp | null {
  const stampPath = platformUiBuildStampPath(repoRoot);
  if (!fs.existsSync(stampPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(stampPath, 'utf8')) as PlatformUiBuildStamp;
    if (parsed.schema !== 1 || typeof parsed.hash !== 'string' || parsed.hash.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** The kind of compression this environment asks for (`APPENDO_PRECOMPRESS_FAST=1` is the CI mode). */
export function requestedPrecompress(env: NodeJS.ProcessEnv = process.env): 'fast' | 'full' {
  return precompressFastRequested(env) ? 'fast' : 'full';
}

/**
 * A reused client build may carry the weaker CI compression, and users would download those larger
 * files. True when this run asks for full compression and the files are not known to have it.
 */
export function reusedDistNeedsRecompress(
  stamp: PlatformUiBuildStamp | null,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return requestedPrecompress(env) === 'full' && stamp?.precompress !== 'full';
}

/** Rewrites the compressed files of a reused client build when they are weaker than asked for. */
export async function recompressReusedDist(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const stamp = readPlatformUiBuildStamp(repoRoot);
  if (!stamp || !reusedDistNeedsRecompress(stamp, env)) return false;
  await precompressDistAssets(repoRoot, undefined, env);
  writePlatformUiBuildStamp(repoRoot, stamp.hash, 'full');
  return true;
}

export function writePlatformUiBuildStamp(
  repoRoot: string,
  hash: string,
  precompress?: 'fast' | 'full',
): void {
  const stampPath = platformUiBuildStampPath(repoRoot);
  fs.mkdirSync(path.dirname(stampPath), { recursive: true });
  const stamp: PlatformUiBuildStamp = { schema: 1, hash, ...(precompress ? { precompress } : {}) };
  fs.writeFileSync(stampPath, `${JSON.stringify(stamp)}\n`, 'utf8');
}

function walkDistFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkDistFiles(abs));
    else if (entry.isFile()) out.push(abs);
  }
  return out;
}

/** Null when dist/index.html, a JS chunk, and every precompressed sibling are present. */
export function platformUiDistReuseBlocker(distDir: string): string | null {
  const indexHtml = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtml) || fs.statSync(indexHtml).size === 0) return 'dist/index.html is missing';
  const assetsDir = path.join(distDir, 'assets');
  const files = walkDistFiles(assetsDir);
  if (!files.some((file) => file.endsWith('.js'))) return 'dist/assets has no javascript bundle';
  const missing: string[] = [];
  for (const file of files) {
    if (file.endsWith('.gz') || file.endsWith('.br')) continue;
    if (!COMPRESSIBLE_EXTENSIONS.has(path.extname(file))) continue;
    if (fs.statSync(file).size < PRECOMPRESS_MIN_BYTES) continue;
    for (const suffix of ['.gz', '.br'] as const) {
      const sibling = `${file}${suffix}`;
      if (!fs.existsSync(sibling) || fs.statSync(sibling).size === 0) {
        missing.push(path.relative(distDir, sibling).split(path.sep).join('/'));
      }
    }
  }
  if (missing.length > 0) {
    return `precompressed dist files missing (${missing.slice(0, 4).join(', ')})`;
  }
  return null;
}

export function decidePlatformUiBuild(input: {
  force: boolean;
  currentHash: string;
  stampHash: string | null;
  distBlocker: string | null;
}): PlatformUiBuildDecision {
  if (input.force) return { action: 'rebuild', reason: '--force-ui-build' };
  if (!input.stampHash) return { action: 'rebuild', reason: 'no previous UI build stamp' };
  if (input.stampHash !== input.currentHash) return { action: 'rebuild', reason: 'UI inputs changed' };
  if (input.distBlocker) return { action: 'rebuild', reason: input.distBlocker };
  return { action: 'reuse', reason: 'UI sources, vite config, and lockfile unchanged' };
}

export function runPlatformServerBundle(repoRoot: string, logPath: string): void {
  const child = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/build-server-bundle.ts'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  const combined = `${child.stdout ?? ''}${child.stderr ?? ''}`;
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.writeFileSync(logPath, combined, 'utf8');
  if (child.status !== 0) {
    throw new Error(`server bundle failed (see ${logPath})`);
  }
}
