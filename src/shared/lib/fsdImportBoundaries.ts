import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * FSD import graph guard (AGENTS.md always-on rule 5):
 * - `features/` must not import `pages/` or `widgets/`.
 * - A `features/<slice>` must not import another `features/<slice>`.
 * - `shared/` must not import `features/`, `widgets/` or `pages/`.
 * - `widgets/` may import `features/` and `shared/`, but not `pages/`.
 *   A widget composes several features; one feature never reaches into another.
 *
 * Imports are resolved to a path under `src/`, so `@/…` aliases and relative
 * imports are both checked. Test files are skipped.
 */

const IMPORT_SPECIFIER_RE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      if (entry === '__tests__') continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

/** Returns the import target as a path relative to `src/`, or null when it is a package. */
function resolveToSrcRelative(srcRoot: string, filePath: string, specifier: string): string | null {
  let absolute: string;
  if (specifier.startsWith('@/')) {
    absolute = path.join(srcRoot, specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    absolute = path.resolve(path.dirname(filePath), specifier);
  } else {
    return null;
  }
  const relative = path.relative(srcRoot, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

function checkLayer(
  srcRoot: string,
  layer: 'features' | 'shared' | 'widgets',
  violations: string[],
): void {
  const layerRoot = path.join(srcRoot, layer);
  if (!existsSync(layerRoot)) return;
  for (const filePath of collectSourceFiles(layerRoot)) {
    const fromRel = path.relative(srcRoot, filePath).split(path.sep).join('/');
    const fromSlice = fromRel.split('/')[1];
    const content = readFileSync(filePath, 'utf8');
    for (const match of content.matchAll(IMPORT_SPECIFIER_RE)) {
      const target = resolveToSrcRelative(srcRoot, filePath, match[1]);
      if (!target) continue;
      const [targetLayer, targetSlice] = target.split('/');
      let reason: string | null = null;
      if (targetLayer === 'pages') {
        reason = `${layer}/ must not import pages/`;
      } else if (layer !== 'widgets' && targetLayer === 'widgets') {
        reason = `${layer}/ must not import widgets/`;
      } else if (layer === 'shared' && targetLayer === 'features') {
        reason = 'shared/ must not import features/';
      } else if (layer === 'features' && targetLayer === 'features' && targetSlice && targetSlice !== fromSlice) {
        reason = `features/${fromSlice} must not import features/${targetSlice}`;
      }
      if (reason) violations.push(`${fromRel}: ${match[1]} (${reason})`);
    }
  }
}

export function findFsdBoundaryViolations(srcRoot = path.resolve(process.cwd(), 'src')): string[] {
  const violations: string[] = [];
  checkLayer(srcRoot, 'features', violations);
  checkLayer(srcRoot, 'shared', violations);
  checkLayer(srcRoot, 'widgets', violations);
  return violations;
}
