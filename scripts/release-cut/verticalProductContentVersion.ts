import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { formatSemver, parseSemver } from './semver';

const SKIP_DIR = new Set(['node_modules', 'dist', 'coverage', '.git']);

/** Semver core, dropping any build-metadata suffix. */
export function verticalProductSemverBase(version: string): string {
  return formatSemver(parseSemver(version));
}

export function verticalProductContentVersionPattern(version: string): boolean {
  return /^\d+\.\d+\.\d+\+[0-9a-f]{12}$/.test(version);
}

/**
 * Directory that holds `src/domain/vertical`. Dev and the identity clone use the repo root.
 * A copy-only release keeps sources under `source/`.
 */
export function resolveVerticalProductContentRoot(start: string): string {
  if (fs.existsSync(path.join(start, 'src', 'domain', 'vertical'))) return start;
  const nested = path.join(start, 'source');
  if (fs.existsSync(path.join(nested, 'src', 'domain', 'vertical'))) return nested;
  return start;
}

function collectFiles(root: string, relPosix: string, out: string[]): void {
  const abs = path.join(root, relPosix);
  if (!fs.existsSync(abs)) return;
  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    out.push(relPosix);
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of fs.readdirSync(abs)) {
    if (SKIP_DIR.has(name)) continue;
    collectFiles(root, `${relPosix}/${name}`, out);
  }
}

function verticalProductContentFiles(repoRoot: string): string[] {
  const files: string[] = [];
  collectFiles(repoRoot, 'src/domain/vertical', files);
  collectFiles(repoRoot, 'src/server/domain/vertical', files);
  collectFiles(repoRoot, 'src/shared/ui/vertical', files);
  collectFiles(repoRoot, 'src/core/packages/verticalProductPackage.ts', files);
  collectFiles(repoRoot, 'src/core/packages/verticalProductPackagePackRecipe.ts', files);
  const featuresDir = path.join(repoRoot, 'src', 'features');
  if (fs.existsSync(featuresDir)) {
    for (const name of fs.readdirSync(featuresDir)) {
      if (name.startsWith('vertical-')) collectFiles(repoRoot, `src/features/${name}`, files);
    }
  }
  for (const rel of ['culture-packs/overlays', 'src/core/system-extensions/culture-packs/overlays']) {
    const dir = path.join(repoRoot, rel);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith('private-vertical.')) files.push(`${rel}/${name}`);
    }
  }
  files.sort();
  return files;
}

function fileBytesForHash(repoRoot: string, rel: string): Buffer {
  const bytes = fs.readFileSync(path.join(repoRoot, rel));
  if (rel !== 'src/core/packages/verticalProductPackage.ts') return bytes;
  const normalized = bytes.toString('utf8').replace(
    /export const VERTICAL_PRODUCT_PACKAGE_VERSION = '[^']*';/,
    "export const VERTICAL_PRODUCT_PACKAGE_VERSION = '0.0.0';",
  );
  return Buffer.from(normalized);
}

/** First 12 hex chars of the private-vertical package inputs. The version constant is normalized so writing it does not change the hash. */
export function hashVerticalProductPackageContent(repoRoot: string): string {
  const root = resolveVerticalProductContentRoot(repoRoot);
  const files = verticalProductContentFiles(root);
  if (files.length === 0) {
    throw new Error(`No private-vertical package files to hash under ${root}`);
  }
  const hash = createHash('sha256');
  for (const rel of files) {
    hash.update(rel);
    hash.update('\0');
    hash.update(fileBytesForHash(root, rel));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

const contentVersionCache = new Map<string, string>();

export function clearVerticalProductContentVersionCache(): void {
  contentVersionCache.clear();
}

/**
 * Install and About identity for the private-vertical package.
 * `0.3.34+<sha12>` changes whenever hashed package content changes, and stays put when it does not.
 */
export function verticalProductContentPackageVersion(repoRoot: string, baseVersion: string): string {
  const root = path.resolve(resolveVerticalProductContentRoot(repoRoot));
  const base = verticalProductSemverBase(baseVersion);
  const cacheKey = `${root}\0${base}`;
  const cached = contentVersionCache.get(cacheKey);
  if (cached) return cached;
  const version = `${base}+${hashVerticalProductPackageContent(root)}`;
  contentVersionCache.set(cacheKey, version);
  return version;
}
