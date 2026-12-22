import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CliError, formatGitFailure, GIT_MAX_BUFFER } from './util';
import { retiredPackageSegments } from '../../../scripts/hygiene/extensionFootprintTokens.mjs';
import {
  tokenLegacyOptionalProductStem,
  tokenLegacyPrivateProductStem,
  tokenVpkgLegacyStem,
} from '../../../scripts/hygiene/verticalFootprintTokens.mjs';

/** Public export never ships Electron, Docker, packages, secrets, or dist samples. */
export const PUBLIC_EXPORT_BLOCKED = [
  /(^|\/)electron(\/|$)/i,
  /(^|\/)Dockerfile$/,
  /docker-compose[^/]*$/i,
  /(^|\/)\.dockerignore$/,
  /(^|\/)package-staging(\/|$)/i,
  /(^|\/)packages(\/|$)/i,
  /(^|\/)dist-staging(\/|$)/i,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)dist(\/|$)/,
  /(^|\/)runtime(\/|$)/,
  /(^|\/)settings\.json$/,
  /(^|\/)\.env($|\.)/,
  /(^|\/)secrets(\/|$)/i,
  /(^|\/)\.github\/workflows(\/|$)/,
];

const SHORT_STEM = tokenVpkgLegacyStem();
const LONG_STEMS = [tokenLegacyPrivateProductStem(), tokenLegacyOptionalProductStem()];
const PRIVATE_PRODUCT_STEMS = [SHORT_STEM, ...LONG_STEMS];

/** Path segments that mean package code leaked into the public tree. */
export const PUBLIC_EXPORT_LEAK_SEGMENTS: readonly string[] = [
  ...PRIVATE_PRODUCT_STEMS,
  ...retiredPackageSegments(),
  'git-workspace',
  'package-staging',
  'dist-staging',
];

const CONTENT_LEAK_MARKERS = ['package-staging/', 'AppEndO-Pkg-', 'appendo-host:'];

/**
 * Main's package server-module mechanism names the host import in these files.
 * They are platform code, not a package tree. The markers still fail everywhere else.
 */
export const PUBLIC_EXPORT_HOST_MARKER_FILES = new Set([
  'docs/standards/messaging-channels.md',
  'docs/standards/package-ui.md',
  'scripts/package-repo-pack.ts',
  'src/config/projectStandards.ts',
  'src/server/services/package-runtime/__tests__/packageServerModuleRuntime.service.test.ts',
  'src/server/services/package-runtime/packageServerModuleHost.ts',
  'src/server/services/package-runtime/packageServerModuleRuntime.service.ts',
  'src/server/services/package-runtime/packageSessionContext.service.ts',
  'tsconfig.json',
]);

/**
 * Release tooling, its tests and its docs: they name every marker (the check itself, the package
 * repo list, fixtures). They carry no package code, so any marker is allowed in them (#189).
 */
export const PUBLIC_EXPORT_TOOLING_FILES = new Set([
  'docs/release/appendo-release.md',
  'tools/appendo-cli/package-repos.example.json',
  'tools/appendo-cli/src/commands/partRelease.ts',
  'tools/appendo-cli/src/publicExport.ts',
  'tools/appendo-cli/src/publishPlatform.ts',
  'tools/appendo-cli/__tests__/packageSync.test.ts',
  'tools/appendo-cli/__tests__/platformBinPack.test.ts',
  'tools/appendo-cli/__tests__/publicExport.test.ts',
  'tools/appendo-cli/__tests__/publishPlatform.test.ts',
]);

export function allowPlatformHostMarker(rel: string, marker: string): boolean {
  const normalized = rel.split(path.sep).join('/');
  if (PUBLIC_EXPORT_TOOLING_FILES.has(normalized)) return true;
  if (marker !== 'appendo-host:' && marker !== 'AppEndO-Pkg-') return false;
  return PUBLIC_EXPORT_HOST_MARKER_FILES.has(normalized);
}

export const PUBLIC_EXPORT_REPO = 'mirshahreza/AppEndO-Release';
export const PUBLIC_EXPORT_DEFAULT_BRANCH = 'release-from-platform';
/** Platform commit the public tree is built from. Not the side-branch working tree. */
export const PUBLIC_EXPORT_DEFAULT_REF = 'origin/main';

/**
 * Files owned by the public release repo. A tree replace keeps these and does not
 * overwrite them with the platform copy. Docker files are not kept.
 */
export const PUBLIC_EXPORT_RELEASE_OWNED = [
  'LICENSE',
  'README.md',
  'README-PUBLISH.md',
  'CHANGELOG.md',
  'CODE_OF_CONDUCT.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
] as const;

/** Release-repo files a tree replace must not delete or overwrite. Docker is not kept. */
export function isPreservedReleasePath(rel: string): boolean {
  const normalized = rel.split(path.sep).join('/');
  if ((PUBLIC_EXPORT_RELEASE_OWNED as readonly string[]).includes(normalized)) return true;
  if (normalized === '.github/PULL_REQUEST_TEMPLATE.md') return true;
  if (normalized.startsWith('.github/ISSUE_TEMPLATE/')) return true;
  return false;
}

export function isBlockedPublicExportPath(rel: string): boolean {
  const normalized = rel.split(path.sep).join('/');
  return PUBLIC_EXPORT_BLOCKED.some((pattern) => pattern.test(normalized));
}

export function isPublicExportLeakPath(rel: string): boolean {
  const normalized = rel.split(path.sep).join('/').toLowerCase();
  const segments = normalized.split('/').filter(Boolean);
  return segments.some((segment) => (
    PUBLIC_EXPORT_LEAK_SEGMENTS.includes(segment)
    || segment.startsWith(`${SHORT_STEM}-`)
    || LONG_STEMS.some((stem) => segment.startsWith(stem))
  ));
}

export function isExcludedPublicExportPath(rel: string): boolean {
  return isBlockedPublicExportPath(rel) || isPublicExportLeakPath(rel);
}

/** Every content-marker hit, with file and 1-based line. `allow` may drop a harmless hit. */
export function findPublicExportContentLeaks(
  absPath: string,
  rel: string,
  allow?: (rel: string, marker: string) => boolean,
): string[] {
  let text: string;
  try {
    const stat = fs.statSync(absPath);
    if (stat.size > 2_000_000) return [];
    text = fs.readFileSync(absPath, 'utf8');
  } catch {
    return [];
  }
  if (text.includes('\u0000')) return [];
  const normalized = rel.split(path.sep).join('/');
  const hits: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    for (const marker of CONTENT_LEAK_MARKERS) {
      if (!lines[index].includes(marker)) continue;
      if (allow?.(normalized, marker)) continue;
      hits.push(`${normalized}:${index + 1}: contains ${marker}`);
    }
  }
  return hits;
}

export function assertPublicPushBranch(branch: string, confirmMain: boolean): void {
  const name = branch.trim();
  if (!name || name.includes('..') || name.startsWith('-') || name.includes(' ')) {
    throw new CliError(`Refusing public export branch "${branch}".`);
  }
  if (name === 'main' && !confirmMain) {
    throw new CliError('Updating AppEndO-Release main requires --branch main --confirm-main.');
  }
}

export function stagePublicExport(
  files: readonly { rel: string; abs: string }[],
  dest: string,
): { copied: string[]; skipped: string[] } {
  const copied: string[] = [];
  const skipped: string[] = [];
  const leaks: string[] = [];
  for (const file of files) {
    const rel = file.rel.split(path.sep).join('/');
    if (isExcludedPublicExportPath(rel)) {
      skipped.push(rel);
      continue;
    }
    const contentLeaks = findPublicExportContentLeaks(file.abs, rel, allowPlatformHostMarker);
    if (contentLeaks.length > 0) {
      leaks.push(...contentLeaks);
      continue;
    }
    const target = path.join(dest, file.rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file.abs, target);
    copied.push(rel);
  }
  if (leaks.length > 0) {
    const shown = leaks.slice(0, 200);
    const rest = leaks.length - shown.length;
    throw new CliError(`Public export leak check failed:\n${shown.join('\n')}${rest > 0 ? `\n... and ${rest} more` : ''}`);
  }
  const leakedCopies = copied.filter((rel) => isPublicExportLeakPath(rel));
  if (leakedCopies.length > 0) {
    throw new CliError(`Public export leak check failed:\n${leakedCopies.slice(0, 20).join('\n')}`);
  }
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'EXPORT.txt'), [
    `Destined for ${PUBLIC_EXPORT_REPO}.`,
    'Electron, Docker, packages, package-staging, dist-staging, and secrets are left out.',
    '',
  ].join('\n'));
  return { copied, skipped };
}

export function listSourceFiles(source: string): { rel: string; abs: string }[] {
  const root = path.resolve(source);
  const files: { rel: string; abs: string }[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (isExcludedPublicExportPath(rel)) continue;
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else files.push({ rel, abs });
    }
  };
  walk(root);
  return files;
}

/**
 * Fetch `origin/<branch>` when the ref is `origin/...`, then check that commit out
 * in a detached worktree. The caller must run `cleanup`.
 */
export function materializeReleaseWorktree(
  repoRoot: string,
  releaseRef: string,
  env: NodeJS.ProcessEnv,
): { dir: string; sha: string; cleanup: () => void } {
  const ref = releaseRef.trim();
  if (!ref || ref.startsWith('-') || ref.includes('..') || /\s/.test(ref)) {
    throw new CliError(`Refusing release ref "${releaseRef}".`);
  }
  if (ref.startsWith('origin/')) {
    const branch = ref.slice('origin/'.length);
    if (!branch) throw new CliError(`Refusing release ref "${releaseRef}".`);
    runGit(repoRoot, ['fetch', 'origin', branch], env);
  }
  const sha = runGit(repoRoot, ['rev-parse', '--verify', ref], env);
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-release-src-'));
  const dir = path.join(parent, 'src');
  try {
    runGit(repoRoot, ['worktree', 'add', '--detach', dir, sha], env);
  } catch (error) {
    fs.rmSync(parent, { recursive: true, force: true });
    throw error;
  }
  return {
    dir,
    sha,
    cleanup: () => {
      spawnSync('git', ['-C', repoRoot, 'worktree', 'remove', '--force', dir], { encoding: 'utf8' });
      fs.rmSync(parent, { recursive: true, force: true });
    },
  };
}

export function sourceRevision(source: string): string {
  const child = spawnSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (child.status !== 0) return 'unknown';
  return child.stdout.trim();
}

export type PublicExportDiffSummary = {
  fileCount: number;
  added: number;
  removed: number;
  changed: number;
};

export function summarizeTreeDiff(before: readonly string[], after: readonly string[]): PublicExportDiffSummary {
  const left = new Set(before);
  const right = new Set(after);
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const file of right) {
    if (!left.has(file)) added += 1;
    else changed += 1;
  }
  for (const file of left) {
    if (!right.has(file)) removed += 1;
  }
  return { fileCount: right.size, added, removed, changed };
}

export function gitEnvWithToken(env: NodeJS.ProcessEnv, tokenEnvName: string): NodeJS.ProcessEnv {
  const token = env[tokenEnvName]?.trim();
  if (!token) return { ...env, GIT_TERMINAL_PROMPT: '0' };
  const askpass = path.join(osTmp(), `appendo-askpass-${process.pid}.sh`);
  fs.writeFileSync(askpass, '#!/bin/sh\ncase "$1" in\n  *Username*) printf "%s" "x-access-token" ;;\n  *) printf "%s" "$APPENDO_GIT_TOKEN" ;;\nesac\n', { mode: 0o700 });
  return {
    ...env,
    APPENDO_GIT_TOKEN: token,
    GIT_ASKPASS: askpass,
    GIT_TERMINAL_PROMPT: '0',
  };
}

function osTmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-export-'));
}

export function runGit(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv): string {
  const child = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (child.error) throw new CliError(`git ${args[0]} failed: ${child.error.message}`);
  if (child.status !== 0) throw new CliError(formatGitFailure(args[0] ?? 'git', child.stderr || '', child.stdout || ''));
  return (child.stdout ?? '').trim();
}

export function resolveGitAuthor(repoRoot: string, authorFlag: string | undefined): { name: string; email: string } {
  const typed = authorFlag?.trim();
  if (typed) {
    const match = typed.match(/^(.+?)\s*<([^>]+)>$/);
    if (!match || !match[1].trim() || !match[2].trim()) {
      throw new CliError('--author must look like "Name <email>".');
    }
    return { name: match[1].trim(), email: match[2].trim() };
  }
  const name = spawnSync('git', ['-C', repoRoot, 'config', '--get', 'user.name'], { encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER }).stdout?.trim();
  const email = spawnSync('git', ['-C', repoRoot, 'config', '--get', 'user.email'], { encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER }).stdout?.trim();
  if (!name || !email) {
    throw new CliError('No git author. Set user.name and user.email, or pass --author "Name <email>".');
  }
  return { name, email };
}

export function authorEnv(env: NodeJS.ProcessEnv, author: { name: string; email: string }): NodeJS.ProcessEnv {
  return {
    ...env,
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
  };
}
