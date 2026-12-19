/**
 * private-vertical product builds must not ship optional-product / optional-product.
 * Marker blocks are removed before the bundler resolves imports, and again
 * when the private-vertical source snapshot is copied.
 */
import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';

export const VERTICAL_PRODUCT_BUILD_PROFILE = 'private-vertical';
export const VERTICAL_PRODUCT_EXCLUDE_START = '// private-vertical-product-exclude:start';
export const VERTICAL_PRODUCT_EXCLUDE_END = '// private-vertical-product-exclude:end';

/** Node package that only the optional-product print-label service imports. */
export const VERTICAL_PRODUCT_FORBIDDEN_PACKAGES = ['qrcode'] as const;

const PRODUCT_TEXT_RE = /(?:^|[^a-z0-9])(?:optional-product|optional-product)(?:[^a-z0-9]|$)/i;

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => name.startsWith('node:') ? name.slice(5) : `node:${name}`),
]);

const EXCLUDE_BLOCK_RE = /[ \t]*\/\/ private-vertical-product-exclude:start[\s\S]*?\/\/ private-vertical-product-exclude:end[ \t]*\r?\n?/g;

export function isVerticalProductProductBuild(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.APPENDO_BUILD_PROFILE === VERTICAL_PRODUCT_BUILD_PROFILE;
}

export function stripVerticalProductProductExcludeBlocks(source: string): string {
  return source.replace(EXCLUDE_BLOCK_RE, '');
}

/**
 * Paths that belong to the collection product and must not be copied into a private-vertical package.
 * A path segment that contains the product name is enough; the guard files themselves
 * are allow-listed because they have to name what they reject.
 */
export const VERTICAL_PRODUCT_ALT_SCAN_EXCEPTIONS = new Set([
  'scripts/release-cut/verticalProductSourceExclusion.ts',
  'scripts/release-cut/verticalProductEsbuildPlugin.ts',
  'scripts/release-cut/__tests__/verticalProductSourceExclusion.test.ts',
  'scripts/server-bundle-import-meta.ts',
  // Names the vertical folders (vertical, optional-product) that core must not import; used only by its test, never bundled.
  'src/shared/lib/verticalImportBoundaries.ts',
]);

const VERTICAL_PRODUCT_ALT_SCAN_EXCEPTIONS_LOWER = new Set(
  [...VERTICAL_PRODUCT_ALT_SCAN_EXCEPTIONS].map((rel) => rel.toLowerCase()),
);

function pathSegmentNamesOptionalAltProduct(segment: string): boolean {
  const base = segment.replace(/\.[^.]+$/, '').toLowerCase();
  if (!base) return false;
  if (base.includes('optional-product')) return true;
  if (base.startsWith('optional-product')) return true;
  if (base.split(/[-_.]/).some((token) => token === 'optional-product' || token === 'optional-product')) return true;
  return /(?:^|[^a-z])(?:optional-product)(?:[^a-z]|$)/.test(base);
}

export function isVerticalProductExcludedVerticalRel(relFile: string): boolean {
  const norm = relFile.replace(/\\/g, '/').toLowerCase();
  if (VERTICAL_PRODUCT_ALT_SCAN_EXCEPTIONS.has(norm)) return false;
  return norm.split('/').some((part) => pathSegmentNamesOptionalAltProduct(part));
}

export function verticalProductProductTextHit(text: string): string | null {
  const match = text.match(PRODUCT_TEXT_RE);
  return match ? match[0].trim() : null;
}

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.sql', '.md', '.html', '.css', '.txt',
]);

function isTextRel(rel: string): boolean {
  const ext = path.extname(rel).toLowerCase();
  return TEXT_EXTENSIONS.has(ext) || path.basename(rel) === 'package.json';
}

export type VerticalProductAltProductHit = { rel: string; sample: string };

function altProductScanRelKey(rel: string): string {
  const norm = rel.replace(/\\/g, '/').toLowerCase();
  return norm.startsWith('source/') ? norm.slice('source/'.length) : norm;
}

export function findVerticalProductAltProductTextHits(
  root: string,
  options?: { stripMarkers?: boolean },
): VerticalProductAltProductHit[] {
  const hits: VerticalProductAltProductHit[] = [];
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (isVerticalProductExcludedVerticalRel(rel) || VERTICAL_PRODUCT_ALT_SCAN_EXCEPTIONS_LOWER.has(altProductScanRelKey(rel))) continue;
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile() || !isTextRel(rel)) continue;
      if (rel.endsWith('.map')) continue;
      let text = fs.readFileSync(full, 'utf8');
      if (options?.stripMarkers !== false) {
        text = stripVerticalProductProductExcludeBlocks(text);
      }
      const sample = verticalProductProductTextHit(text);
      if (sample) hits.push({ rel, sample });
    }
  };
  walk(root);
  return hits;
}

export function stripQrcodeFromPackageJson(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}): void {
  for (const name of VERTICAL_PRODUCT_FORBIDDEN_PACKAGES) {
    delete pkg.dependencies?.[name];
    delete pkg.devDependencies?.[name];
    delete pkg.optionalDependencies?.[name];
    delete pkg.devDependencies?.[`@types/${name}`];
  }
  if (pkg.scripts) {
    for (const key of Object.keys(pkg.scripts)) {
      const value = pkg.scripts[key] ?? '';
      if (verticalProductProductTextHit(key) || verticalProductProductTextHit(value)) {
        delete pkg.scripts[key];
      }
    }
  }
}

export function sanitizeVerticalProductPackageJsonFile(pkgPath: string): void {
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    scripts?: Record<string, string>;
  };
  stripQrcodeFromPackageJson(pkg);
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

export function sanitizeVerticalProductSourceTree(sourceRoot: string): void {
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(sourceRoot, full).replace(/\\/g, '/');
      if (isVerticalProductExcludedVerticalRel(rel)) {
        fs.rmSync(full, { recursive: true, force: true });
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (path.basename(full) === 'package.json') {
        sanitizeVerticalProductPackageJsonFile(full);
        continue;
      }
      if (path.basename(full) === 'releaseCutVersions.json') {
        const versions = JSON.parse(fs.readFileSync(full, 'utf8')) as { packages?: Record<string, string> };
        if (versions.packages) {
          for (const key of Object.keys(versions.packages)) {
            if (verticalProductProductTextHit(key)) delete versions.packages[key];
          }
        }
        fs.writeFileSync(full, `${JSON.stringify(versions, null, 2)}\n`, 'utf8');
        continue;
      }
      if (!isTextRel(rel)) continue;
      const raw = fs.readFileSync(full, 'utf8');
      const stripped = raw.includes(VERTICAL_PRODUCT_EXCLUDE_START)
        ? stripVerticalProductProductExcludeBlocks(raw)
        : raw;
      if (stripped !== raw) fs.writeFileSync(full, stripped, 'utf8');
      if (
        rel.startsWith('workspace/platform-registry/')
        && verticalProductProductTextHit(stripped)
      ) {
        fs.rmSync(full, { force: true });
      }
    }
  };
  walk(sourceRoot);
}

const REQUIRE_RE = /require\(\s*["']([^"']+)["']\s*\)/g;
const IMPORT_RE = /import\(\s*["']([^"']+)["']\s*\)/g;

export function externalPackageName(specifier: string): string | null {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) {
    return null;
  }
  if (NODE_BUILTINS.has(specifier)) return null;
  if (specifier.startsWith('@')) {
    const [scope, name] = specifier.split('/');
    if (!scope || !name) return null;
    return `${scope}/${name}`;
  }
  const name = specifier.split('/')[0];
  if (!name || NODE_BUILTINS.has(name)) return null;
  return name;
}

export function collectExternalPackageRequires(source: string): string[] {
  const names = new Set<string>();
  for (const re of [REQUIRE_RE, IMPORT_RE]) {
    re.lastIndex = 0;
    let match = re.exec(source);
    while (match) {
      const name = externalPackageName(match[1] ?? '');
      if (name) names.add(name);
      match = re.exec(source);
    }
  }
  return [...names].sort();
}

export function dependencyNamesFromPackageJson(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}): Set<string> {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ]);
}

export function verticalProductShippedDependencyNames(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}): Set<string> {
  const copy = {
    dependencies: { ...(pkg.dependencies ?? {}) },
    devDependencies: { ...(pkg.devDependencies ?? {}) },
    optionalDependencies: { ...(pkg.optionalDependencies ?? {}) },
    scripts: { ...(pkg.scripts ?? {}) },
  };
  stripQrcodeFromPackageJson(copy);
  return dependencyNamesFromPackageJson(copy);
}

export function assertVerticalProductDistOutput(distDir: string, packageJsonPath: string): void {
  const hits = findVerticalProductAltProductTextHits(distDir, { stripMarkers: false });
  const problems: string[] = hits.slice(0, 20).map((hit) => `${hit.rel} contains ${hit.sample}`);
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    scripts?: Record<string, string>;
  };
  const shipped = verticalProductShippedDependencyNames(pkg);
  const serverBundle = path.join(distDir, 'server.cjs');
  if (fs.existsSync(serverBundle)) {
    for (const name of missingBundledDependencies(fs.readFileSync(serverBundle, 'utf8'), shipped)) {
      problems.push(`dist/server.cjs requires ${name}, which is not in the shipped dependencies`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`private-vertical build still contains optional-product/optional-product or an unpackaged dependency:\n${problems.join('\n')}`);
  }
}

export function assertVerticalProductBuiltTree(root: string, packageJsonPath?: string): void {
  const hits = findVerticalProductAltProductTextHits(root);
  const pkgPath = packageJsonPath ?? path.join(root, 'package.json');
  const problems: string[] = hits.slice(0, 20).map((hit) => `${hit.rel} contains ${hit.sample}`);
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    for (const name of VERTICAL_PRODUCT_FORBIDDEN_PACKAGES) {
      if (pkg.dependencies?.[name] || pkg.optionalDependencies?.[name]) {
        problems.push(`${path.relative(root, pkgPath) || 'package.json'} depends on ${name}`);
      }
    }
    const serverBundle = path.join(root, 'dist', 'server.cjs');
    if (fs.existsSync(serverBundle)) {
      const missing = missingBundledDependencies(fs.readFileSync(serverBundle, 'utf8'), verticalProductShippedDependencyNames(pkg));
      for (const name of missing) {
        problems.push(`dist/server.cjs requires ${name}, which is not in the shipped dependencies`);
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`private-vertical build still contains optional-product/optional-product or an unpackaged dependency:\n${problems.join('\n')}`);
  }
}

export function missingBundledDependencies(serverSource: string, shipped: Set<string>): string[] {
  return collectExternalPackageRequires(serverSource).filter((name) => !shipped.has(name));
}
