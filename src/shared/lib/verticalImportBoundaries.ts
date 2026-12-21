import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Vertical import guard (decision 5A of the tech-debt review): core AppEndO code must not
 * import the product verticals (vertical, optional-product). A vertical plugs into core through an
 * extension point (a registry the vertical fills at boot), so core keeps working when the
 * vertical is not shipped — the first step towards moving both verticals out of this repo.
 *
 * Imports are resolved to a path under `src/`; test files are skipped. Existing imports are
 * listed in scripts/ci/vertical-import-baseline.txt and may only be removed from it.
 */

const IMPORT_SPECIFIER_RE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

/** Vertical path patterns; each vertical's full name sits in its package block. */
const VERTICAL_PATH_PATTERNS: string[] = [
  '(^|\\/)(vertical|optional-product)([-_/.]|$)',
  '\\/(vertical|optional-product|Vertical|optional-product)[A-Z]',
  // appendo-package:private-vertical:start
  'private-vertical',
  // appendo-package:private-vertical:end
];

const VERTICAL_PATH_RE = new RegExp(VERTICAL_PATH_PATTERNS.join('|'), 'i');

/**
 * Composition roots: the only core files allowed to name the verticals, so they can hand them
 * to core through an extension point (for example the server boot hooks).
 */
export const VERTICAL_COMPOSITION_ROOTS: readonly string[] = [
  'server/verticals/installedServerVerticals.ts',
  // Host module lists: they hand the package-manifest contract to installed packages.
  'core/packages/ensurePackageUiRuntime.ts',
  'server/services/package-runtime/packageServerModuleHost.ts',
  'server/services/api-catalog/builtInProductApiCatalogOperations.ts',
  'server/verticals/serverVerticalImportBridge.ts',
  'app/platform/installedClientVerticals.ts',
  'app/platform/clientVerticalLeftoverBridge.ts',
  'app/platform/clientVerticalServerSafeBridge.ts',
  'domain/component-designer/designerGridVerticalExtension.ts',
  'core/culture/productCultureVerticalBridge.ts',
  'core/packages/ownedPackagePageModule.ts',
  'shared/ui/geoResponsibilityInlineListDialogBridge.ts',
  // Pinned designer shell for member dossier page modules (issue #678).
  'app/platform/memberDossierDesignerPublishedShell.tsx',
  // Test boot registers an installed client vertical the same way production loads it from the package.
  'test/vitest.setup.ts',
];

/** True when a path under `src/` belongs to a product vertical. */
export function isVerticalPath(srcRelative: string): boolean {
  return VERTICAL_PATH_RE.test(`/${srcRelative}`);
}

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      if (entry === '__tests__' || entry === 'generated') continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) files.push(fullPath);
  }
  return files;
}

function resolveToSrcRelative(srcRoot: string, filePath: string, specifier: string): string | null {
  let absolute: string;
  if (specifier.startsWith('@/')) absolute = path.join(srcRoot, specifier.slice(2));
  else if (specifier.startsWith('.')) absolute = path.resolve(path.dirname(filePath), specifier);
  else return null;
  const relative = path.relative(srcRoot, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

/** `file: specifier` for every core → vertical import. */
export function findVerticalImportViolations(srcRoot = path.resolve(process.cwd(), 'src')): string[] {
  const violations: string[] = [];
  for (const filePath of collectSourceFiles(srcRoot)) {
    const fromRel = path.relative(srcRoot, filePath).split(path.sep).join('/');
    if (isVerticalPath(fromRel) || VERTICAL_COMPOSITION_ROOTS.includes(fromRel)) continue;
    const content = readFileSync(filePath, 'utf8');
    for (const match of content.matchAll(IMPORT_SPECIFIER_RE)) {
      const target = resolveToSrcRelative(srcRoot, filePath, match[1]);
      if (target && isVerticalPath(target)) violations.push(`${fromRel}: ${match[1]}`);
    }
  }
  return [...new Set(violations)].sort();
}
