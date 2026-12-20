import fs from 'node:fs';
import path from 'node:path';

/**
 * Forbidden terms in the **public OSS** release tree (AppEndO-Release).
 * Path-based excludes are not enough — scrub + scan before publish.
 */
export const OSS_PUBLIC_FORBIDDEN_PATTERNS: RegExp[] = [
  /private-vertical/i,
  /optional-product/i,
  /appendo[-_]?private-vertical/i,
  /appendorivate-vertical/i,
  /appendo[-_]?pv/i,
  /ds_clone_private-vertical/i,
  /clone[-_]private-vertical/i,
  /package[-_]private-vertical/i,
  /محصول-خصوصی/u,
  /AppEndOrivateVertical/i,
  /\bpv-phase\d/i,
  /\bpv:/i,
  /\bprivate-vertical:/i,
  /npm run private-vertical/i,
  /npm run pv:/i,
];

const SKIP_SCAN_DIR_NAMES = new Set(['node_modules', '.git', 'coverage', 'packages']);

const TEXT_LIKE_EXT = new Set([
  '.md',
  '.txt',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.yml',
  '.yaml',
  '.sql',
  '.html',
  '.css',
  '.svg',
  '.vue',
  '.mdx',
]);

export function textLooksScannable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot === -1) {
    return lower === 'dockerfile' || lower === 'license' || lower === 'makefile';
  }
  return TEXT_LIKE_EXT.has(lower.slice(dot));
}

export function findForbiddenLexiconMatches(text: string): string[] {
  const hits: string[] = [];
  for (const pattern of OSS_PUBLIC_FORBIDDEN_PATTERNS) {
    if (pattern.test(text)) {
      hits.push(pattern.source);
    }
  }
  return hits;
}

export type OssLexiconViolation = { relPath: string; patterns: string[] };

export function collectOssLexiconViolations(rootDir: string, options?: { includeDist?: boolean }): OssLexiconViolation[] {
  const includeDist = options?.includeDist ?? true;
  const violations: OssLexiconViolation[] = [];

  const walk = (absDir: string): void => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (!includeDist && (entry.name === 'dist' || rel === 'dist')) continue;
        if (SKIP_SCAN_DIR_NAMES.has(entry.name)) continue;
        walk(full);
        continue;
      }
      if (!includeDist && rel.startsWith('dist/')) continue;
      if (!textLooksScannable(entry.name)) continue;
      const stat = fs.statSync(full);
      if (stat.size > 8 * 1024 * 1024) continue;
      const body = fs.readFileSync(full, 'utf8');
      const patterns = findForbiddenLexiconMatches(body);
      if (patterns.length > 0) {
        violations.push({ relPath: rel, patterns });
      }
    }
  };

  walk(rootDir);
  return violations;
}

export function assertPublicOssLexiconClean(rootDir: string, options?: { includeDist?: boolean }): void {
  const violations = collectOssLexiconViolations(rootDir, options);
  if (violations.length === 0) return;
  const preview = violations
    .slice(0, 24)
    .map((v) => `${v.relPath} (${v.patterns.join(', ')})`)
    .join('; ');
  const more = violations.length > 24 ? ` … +${violations.length - 24} more` : '';
  throw new Error(`OSS lexicon gate: forbidden private-vertical product terms in public tree: ${preview}${more}`);
}

/** Community / operator-facing files shipped on AppEndO-Release (not full scrubbed `source/`). */
export const OSS_PUBLISH_SURFACE_REL_PATHS = [
  'README.md',
  'README-PUBLISH.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'CHANGELOG.md',
  'DEPLOY.md',
  'MANIFEST.json',
  'source/CHANGELOG.md',
  'source/README.md',
  'source/docs/LICENSE-FAQ.md',
  'source/CLONE_PROFILE.md',
  'source/CLONE_PROFILE.json',
  'source/settings.recommended.json',
  'Dockerfile',
  'docker-compose.yml',
  '.dockerignore',
  'docker/entrypoint.sh',
  'docker/prepare-settings.mjs',
  'docs/index.html',
] as const;

export function assertPublicOssLexiconCleanPublishSurfaces(publicOssDir: string): void {
  const violations: OssLexiconViolation[] = [];

  for (const rel of OSS_PUBLISH_SURFACE_REL_PATHS) {
    const abs = path.join(publicOssDir, rel);
    if (!fs.existsSync(abs)) continue;
    const body = fs.readFileSync(abs, 'utf8');
    const patterns = findForbiddenLexiconMatches(body);
    if (patterns.length > 0) {
      violations.push({ relPath: rel, patterns });
    }
  }

  const githubDir = path.join(publicOssDir, '.github');
  if (fs.existsSync(githubDir)) {
    violations.push(...collectOssLexiconViolations(githubDir));
  }

  if (violations.length === 0) return;
  const preview = violations
    .slice(0, 24)
    .map((v) => `${v.relPath} (${v.patterns.join(', ')})`)
    .join('; ');
  const more = violations.length > 24 ? ` … +${violations.length - 24} more` : '';
  throw new Error(`OSS lexicon gate: forbidden private-vertical product terms on publish surfaces: ${preview}${more}`);
}