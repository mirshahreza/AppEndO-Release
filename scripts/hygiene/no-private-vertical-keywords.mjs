/**
 * AppEndO-Platform: fail when tracked files contain vertical-package footprint tokens.
 * Run: node scripts/hygiene/no-private-vertical-keywords.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extensionAllowlistedPath,
  forbiddenExtensionContentRegExp,
  forbiddenExtensionPathRegExp,
} from './extensionFootprintTokens.mjs';
import {
  forbiddenContentRegExp,
  forbiddenPathRegExp,
  hasForbiddenFilenameTokenInPath,
} from './verticalFootprintTokens.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const FORBIDDEN_CONTENT_RE = forbiddenContentRegExp();
const FORBIDDEN_PATH_RE = forbiddenPathRegExp();
const FORBIDDEN_EXTENSION_PATH_RE = forbiddenExtensionPathRegExp();
const FORBIDDEN_EXTENSION_CONTENT_RE = forbiddenExtensionContentRegExp();

const SKIP_PATH_RE =
  /(?:^|[\\/])node_modules(?:[\\/]|$)|\.git(?:[\\/]|$)|dist(?:[\\/]|$)|src[\\/]generated(?:[\\/]|$)|^runtime[\\/]models[\\/]/;

const ALLOWLIST = new Set([
  'scripts/hygiene/verticalFootprintTokens.mjs',
  'scripts/hygiene/no-private-vertical-keywords.mjs',
  'scripts/hygiene/__tests__/noPrivateVerticalKeywords.test.ts',
  'scripts/hygiene/scrub-private-vertical-product-names.mjs',
  'scripts/hygiene/scrub-docs-product-names.mjs',
  'scripts/hygiene/scrub-scripts-product-names.mjs',
  'scripts/hygiene/scrub-tracked-product-names.mjs',
  'scripts/hygiene/purge-vertical-package-footprint.mjs',
  'scripts/hygiene/scrub-vertical-footprint-tokens.mjs',
  'scripts/hygiene/list-forbidden-filename-tokens.mjs',
  'scripts/dev/install-vertical-product-package.ts',
  'scripts/hygiene/fix-private-vertical-ts-keys.mjs',
  'scripts/hygiene/generate-platform-vertical-stubs.mjs',
  'scripts/hygiene/scrub-culture-packs.mjs',
  'scripts/hygiene/strip-vertical-npm-scripts.mjs',
  'src/core/packages/packageCreatedByDisplay.ts',
  'src/core/packages/__tests__/packageCreatedByDisplay.test.ts',
  'docs/standards/package-ui.md',
  'docs/standards/package-base-info-vocab.md',
  'docs/development-workflow.md',
  'scripts/release-cut/verticalProductSourceExclusion.ts',
  'scripts/release-cut/verticalProductEsbuildPlugin.ts',
  'src/server/verticals/platformServerVerticalStub.ts',
  'src/app/platform/platformClientVerticalStub.ts',
  'src/config/verticalPackageRuntime.ts',
]);

const SKIP_BINARY_LOCK_RE = /(?:^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/;

const TEXT_EXT = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.mdc',
  '.css',
  '.html',
  '.sql',
  '.txt',
  '.yml',
  '.yaml',
  '.sh',
]);

function listTrackedFiles() {
  const raw = execSync('git ls-files -z', { cwd: repoRoot, encoding: 'buffer' });
  return raw
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

function normalize(rel) {
  return rel.split(path.sep).join('/');
}

const violations = [];

for (const rel of listTrackedFiles()) {
  const norm = normalize(rel);
  if (
    SKIP_PATH_RE.test(norm)
    || SKIP_BINARY_LOCK_RE.test(norm)
    || ALLOWLIST.has(norm)
    || norm === 'tools/appendo-cli/boundary-baseline.txt'
    || norm === 'scripts/measure-platform-loc.mjs'
  ) {
    continue;
  }
  if (
    FORBIDDEN_PATH_RE.test(norm)
    || hasForbiddenFilenameTokenInPath(norm)
    || (!extensionAllowlistedPath(norm) && FORBIDDEN_EXTENSION_PATH_RE.test(norm))
  ) {
    violations.push(`${norm} (path)`);
    continue;
  }
  const ext = path.extname(norm).toLowerCase();
  if (!TEXT_EXT.has(ext)) {
    continue;
  }
  const abs = path.join(repoRoot, rel);
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch {
    continue;
  }
  if (FORBIDDEN_CONTENT_RE.test(text)) {
    FORBIDDEN_CONTENT_RE.lastIndex = 0;
    violations.push(norm);
  }
  FORBIDDEN_CONTENT_RE.lastIndex = 0;
  if (!extensionAllowlistedPath(norm) && FORBIDDEN_EXTENSION_CONTENT_RE.test(text)) {
    FORBIDDEN_EXTENSION_CONTENT_RE.lastIndex = 0;
    violations.push(norm);
  }
  FORBIDDEN_EXTENSION_CONTENT_RE.lastIndex = 0;
}

if (violations.length > 0) {
  console.error(`Vertical or retired package footprint violations: ${violations.length} file(s)`);
  for (const file of violations.slice(0, 100)) {
    console.error(`  ${file}`);
  }
  if (violations.length > 100) {
    console.error(`  … and ${violations.length - 100} more`);
  }
  process.exit(1);
}

console.log('OK: no vertical or retired package footprint in tracked text files or paths.');