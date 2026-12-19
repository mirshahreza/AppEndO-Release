import fs from 'node:fs';
import path from 'node:path';

export type TraceHit = { file: string; term: string; packageId: string };

const TEXT = /\.(c?js|mjs|ts|tsx|json|html|css|map|md|txt|sql|ya?ml|svg|sh|service)$/i;

/**
 * Search a build output (or source tree) for words of forbidden packages. Any hit is a hard failure
 * (no warning-only mode). Matching is case-insensitive on word edges, so `optional-product-` matches `optional-product-objects`
 * but `optional-productast` does not match `optional-product` only when a letter follows the term.
 */
export function scanForTraces(
  root: string,
  terms: readonly { term: string; packageId: string }[],
  options: { skipDirs?: readonly string[]; maxFileBytes?: number } = {},
): TraceHit[] {
  if (terms.length === 0 || !fs.existsSync(root)) return [];
  const skip = new Set(['node_modules', '.git', ...(options.skipDirs ?? [])]);
  const max = options.maxFileBytes ?? 32 * 1024 * 1024;
  const patterns = terms.map((t) => ({
    ...t,
    re: new RegExp(`(^|[^\\p{L}\\p{N}])${t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/[-_]$/.test(t.term) ? '' : '(?![\\p{L}])'}`, 'iu'),
  }));
  const hits: TraceHit[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (!skip.has(entry.name)) walk(full);
        continue;
      }
      for (const p of patterns) {
        if (p.re.test(rel)) hits.push({ file: rel, term: p.term, packageId: p.packageId });
      }
      if (!TEXT.test(entry.name) || fs.statSync(full).size > max) continue;
      const body = fs.readFileSync(full, 'utf8');
      for (const p of patterns) {
        if (p.re.test(body)) hits.push({ file: rel, term: p.term, packageId: p.packageId });
      }
    }
  };
  walk(root);
  return hits;
}

export function formatTraceHits(hits: readonly TraceHit[], limit = 20): string {
  const lines = hits.slice(0, limit).map((h) => `- ${h.file}: "${h.term}" (package ${h.packageId})`);
  if (hits.length > limit) lines.push(`… and ${hits.length - limit} more`);
  return lines.join('\n');
}
