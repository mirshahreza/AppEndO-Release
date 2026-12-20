import fs from 'node:fs';
import path from 'node:path';

const PRECOMPRESSED_SUFFIXES = ['.gz', '.br'] as const;

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(abs));
    } else if (entry.isFile()) {
      out.push(abs);
    }
  }
  return out;
}

/** Repo-relative paths under `dist/` for sibling `.gz` / `.br` assets. */
export function listPrecompressedAssetRels(distDir: string): string[] {
  const assetsDir = path.join(distDir, 'assets');
  return walkFiles(assetsDir)
    .filter((abs) => PRECOMPRESSED_SUFFIXES.some((suffix) => abs.endsWith(suffix)))
    .map((abs) => path.relative(distDir, abs).split(path.sep).join('/'))
    .sort();
}

/**
 * Copy a production `dist/` and keep precompressed siblings.
 * The server serves those files directly and must not compress them again.
 */
export function copyDeployDistTree(srcDist: string, destDist: string): void {
  fs.rmSync(destDist, { recursive: true, force: true });
  fs.cpSync(srcDist, destDist, { recursive: true });
  assertPrecompressedDistCopied(srcDist, destDist);
}

export function assertPrecompressedDistCopied(srcDist: string, destDist: string): void {
  const missing: string[] = [];
  for (const rel of listPrecompressedAssetRels(srcDist)) {
    const dest = path.join(destDist, ...rel.split('/'));
    if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) {
      missing.push(rel);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Deploy dist copy dropped precompressed assets: ${missing.join(', ')}. Ship the built .gz/.br files so the server does not compress them again.`,
    );
  }
}
