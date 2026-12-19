import fs from 'node:fs';
import path from 'node:path';
import type { Catalog } from './products';

/** `**` any depth, `*` within one segment. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i += 1;
      if (glob[i + 1] === '/') i += 1;
    } else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export function ownerOf(catalog: Catalog, rel: string): string | null {
  for (const p of catalog.packages.values()) {
    if (p.sources.some((g) => globToRegExp(g).test(rel))) return p.id;
  }
  return null;
}

const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

export type BoundaryViolation = { file: string; imports: string; from: string; to: string };

/**
 * A package imports only from the platform and from packages named in its `dependsOn`.
 * Relative imports are resolved against the file; bare imports (npm) are ignored.
 */
export function findBoundaryViolations(catalog: Catalog, files: readonly string[]): BoundaryViolation[] {
  const out: BoundaryViolation[] = [];
  for (const rel of files) {
    const from = ownerOf(catalog, rel);
    if (!from) continue;
    const allowed = new Set([from, ...Object.keys(catalog.packages.get(from)?.dependsOn ?? {})]);
    const body = fs.readFileSync(path.join(catalog.root, rel), 'utf8');
    for (const m of body.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (!spec || !spec.startsWith('.')) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      const candidates = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`, `${target}/index.tsx`];
      const to = candidates.map((c) => ownerOf(catalog, c)).find(Boolean) ?? null;
      if (to && !allowed.has(to)) out.push({ file: rel, imports: spec, from, to });
    }
  }
  return out;
}

export function listSourceFiles(root: string, dirs: readonly string[]): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(child);
      else if (/\.(ts|tsx|mts|js|mjs)$/.test(e.name)) out.push(child);
    }
  };
  for (const d of dirs) walk(d);
  return out;
}
