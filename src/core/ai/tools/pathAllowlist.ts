import fs from 'fs';
import path from 'path';

/** Shared allowlist roots for agent read/search tools. */
const AGENT_RUNTIME_READ_ROOTS = [
  'workspace/server-functions/',
  'workspace/designer/',
  'workspace/platform-registry/',
] as const;

/**
 * #201 — read/search scope: the whole source tree minus secrets. Being readable does NOT make a
 * path writable; writes go through `resolveEndoWriteTarget` (endoWriteScope.ts), which refuses
 * the platform core.
 */
export const AGENT_ALLOWLIST_ROOTS = [
  'src/',
  ...AGENT_RUNTIME_READ_ROOTS,
  'packages/',
  'products/',
  'scripts/',
  'tests/',
  'tools/',
  'specs/',
  'changes/',
  'docs/',
  'AGENTS.md',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'vitest.config.ts',
] as const;

const AGENT_ROOT_FILES = new Set(['AGENTS.md', 'package.json', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts']);

const AGENT_DENY_PATTERNS = [
  /(^|\/)\.env/i,
  /(^|\/)settings(\.[\w-]+)?\.json$/i,
  /credentials/i,
  /secrets?(\/|\.)/i,
  /\.(pem|key|pfx|p12)$/i,
  /(^|\/)id_(rsa|ed25519)/i,
  /node_modules/i,
] as const;

/**
 * #201 — tests are searchable again (the agent must read and fix tests). Only the embedding
 * chunk index still skips them to keep the index small.
 */
export const AGENT_SEARCH_EXCLUDE_GLOBS: readonly string[] = [];

const AGENT_INDEX_EXCLUDE_GLOBS = [
  '**/__tests__/**',
  '**/*.test.ts',
  '**/*.test.tsx',
] as const;

export const isAgentSearchExcludedPath = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  return AGENT_SEARCH_EXCLUDE_GLOBS.some((pattern) => matchGlobPattern(pattern, normalized));
};

export const isAgentIndexExcludedPath = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  return AGENT_INDEX_EXCLUDE_GLOBS.some((pattern) => matchGlobPattern(pattern, normalized));
};

const TEXT_FILE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.json', '.md', '.css', '.html', '.sql', '.yml', '.yaml', '.txt',
]);

export const getRepoRoot = (): string => process.cwd();

export const normalizeRelativePath = (input: string): string => (
  input.replace(/\\/g, '/').replace(/^\.\/+/, '').trim()
);

export const isDeniedPath = (relativePath: string): boolean => (
  AGENT_DENY_PATTERNS.some((pattern) => pattern.test(relativePath))
);

export const isAllowlistedPath = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  if (!normalized || isDeniedPath(normalized)) return false;
  if (AGENT_ROOT_FILES.has(normalized)) return true;
  if (normalized === 'runtime' || normalized === 'workspace') return true;

  return AGENT_ALLOWLIST_ROOTS.some((root) => {
    if (AGENT_ROOT_FILES.has(root)) return false;
    const rootDir = root.endsWith('/') ? root.slice(0, -1) : root;
    return normalized === rootDir || normalized.startsWith(root);
  });
};

type PathResolution =
  | { ok: true; relativePath: string; absolutePath: string }
  | { ok: false; error: string };

export const resolveAllowlistedPath = (input: string): PathResolution => {
  const relativePath = normalizeRelativePath(input);
  if (!relativePath) {
    return { ok: false, error: 'Path is required.' };
  }

  if (path.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)) {
    return { ok: false, error: 'Absolute paths are not allowed.' };
  }

  if (relativePath.split('/').some((segment) => segment === '..')) {
    return { ok: false, error: 'Parent directory segments are not allowed.' };
  }

  if (!isAllowlistedPath(relativePath)) {
    return { ok: false, error: `Path "${relativePath}" is outside the agent allowlist.` };
  }

  const repoRoot = path.resolve(getRepoRoot());
  const absolutePath = path.resolve(repoRoot, relativePath);
  const resolvedRelative = path.relative(repoRoot, absolutePath).replace(/\\/g, '/');

  if (!resolvedRelative || resolvedRelative.startsWith('..') || path.isAbsolute(resolvedRelative)) {
    return { ok: false, error: 'Path escapes repository root.' };
  }

  if (isDeniedPath(resolvedRelative)) {
    return { ok: false, error: `Path "${resolvedRelative}" is denied.` };
  }

  return { ok: true, relativePath: resolvedRelative, absolutePath };
};

export const getAllowlistedSearchRoots = (): string[] => (
  AGENT_ALLOWLIST_ROOTS
    .filter((root) => !AGENT_ROOT_FILES.has(root))
    .map((root) => (root.endsWith('/') ? root.slice(0, -1) : root))
);

/** Expand `workspace` (or legacy `runtime`) scope to concrete module read roots for glob/search tools. */
export const expandAgentScopeRoots = (scopePath: string): string[] | null => {
  const normalized = normalizeRelativePath(scopePath);
  if (normalized !== 'workspace' && normalized !== 'runtime') {
    return null;
  }

  return AGENT_RUNTIME_READ_ROOTS.map((root) => (root.endsWith('/') ? root.slice(0, -1) : root));
};

const isLikelyTextFile = (relativePath: string): boolean => {
  const extension = path.extname(relativePath).toLowerCase();
  if (relativePath.endsWith('.md')) return true;
  return TEXT_FILE_EXTENSIONS.has(extension);
};

export const walkAllowlistedFiles = function* walkAllowlistedFiles(
  relativeDir: string,
): Generator<string> {
  const resolved = resolveAllowlistedPath(relativeDir);
  if (!resolved.ok) return;

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved.absolutePath);
  } catch {
    return;
  }

  if (stat.isFile()) {
    if (isLikelyTextFile(resolved.relativePath)) {
      yield resolved.relativePath;
    }
    return;
  }

  if (!stat.isDirectory()) return;

  const entries = fs.readdirSync(resolved.absolutePath, { withFileTypes: true });
  for (const entry of entries) {
    const childRelative = resolved.relativePath
      ? `${resolved.relativePath}/${entry.name}`
      : entry.name;

    if (isDeniedPath(childRelative)) continue;
    if (!isAllowlistedPath(childRelative) && !isAllowlistedPath(`${childRelative}/`)) continue;

    if (entry.isDirectory()) {
      if (entry.name === 'generated' || entry.name === 'dist' || entry.name === '.cache') continue;
      yield* walkAllowlistedFiles(childRelative);
      continue;
    }

    if (entry.isFile() && isLikelyTextFile(childRelative) && !isAgentSearchExcludedPath(childRelative)) {
      yield childRelative;
    }
  }
};

export const matchGlobPattern = (pattern: string, filePath: string): boolean => {
  const normalizedPattern = normalizeRelativePath(pattern);
  const normalizedPath = normalizeRelativePath(filePath);
  const regexSource = normalizedPattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<<GLOBSTAR>>>')
    .replace(/\*/g, '[^/]*')
    .replace(/<<<GLOBSTAR>>>/g, '.*')
    .replace(/\?/g, '[^/]');

  return new RegExp(`^${regexSource}$`).test(normalizedPath);
};
