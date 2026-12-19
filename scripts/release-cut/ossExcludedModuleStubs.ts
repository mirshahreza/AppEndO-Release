import fs from 'node:fs';
import path from 'node:path';

/** Any path segment that belongs to the private vertical (case-insensitive). */
export function isOssPrivateVerticalPath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  const parts = norm.split('/');
  return parts.some((part) => (
    part.includes('private-vertical')
    || part.includes('vertical')
    || part.includes('محصول-خصوصی')
    || part.includes('محصول-خصوصی')
  ));
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);

const NON_BINDING_NAMES = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements',
  'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected',
  'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
  'void', 'while', 'with', 'yield', 'await',
]);

const SKIP_DIR_NAMES = new Set([
  'node_modules', '.git', 'dist', 'coverage', '.appendo-release-staging', '.appendo-private-vertical-staging',
]);

function isBindingName(name: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(name) && !NON_BINDING_NAMES.has(name);
}

/** Value export names a kept file may import after the vertical module is removed. */
export function collectStubExportNames(source: string): { names: string[]; hasDefault: boolean } {
  const names = new Set<string>();
  let hasDefault = /^\s*export\s+default\b/m.test(source);

  const blockRe = /export\s+(type\s+)?\{([^}]+)\}/g;
  let block: RegExpExecArray | null;
  while ((block = blockRe.exec(source))) {
    if (block[1]) continue;
    for (const raw of block[2].split(',')) {
      const part = raw.trim();
      if (!part || part.startsWith('type ')) continue;
      const asMatch = part.match(/^(\S+)\s+as\s+(\S+)$/);
      const exported = (asMatch ? asMatch[2] : part).trim();
      if (exported === 'default') {
        hasDefault = true;
        continue;
      }
      if (isBindingName(exported)) names.add(exported);
    }
  }

  const declRe = /export\s+(?:async\s+)?(?:const|let|var|function|class|enum)\s+([A-Za-z_$][\w$]*)/g;
  let decl: RegExpExecArray | null;
  while ((decl = declRe.exec(source))) {
    if (isBindingName(decl[1])) names.add(decl[1]);
  }

  return { names: [...names].sort(), hasDefault };
}

function renderStub(names: string[]): string {
  const lines = [
    '/* Public snapshot placeholder. The private vertical module is not part of this release. */',
    'function makeExcludedStub(exportName) {',
    '  const call = (...args) => {',
    "    if (/^(is|has|should|can)/i.test(exportName)) return false;",
    "    if (/^(collect|list|getAll|readAll)/i.test(exportName)) return [];",
    "    if (/^filter/i.test(exportName)) return Array.isArray(args[0]) ? args[0] : [];",
    '    return undefined;',
    '  };',
    '  const fn = function excludedModuleStub(...args) { return call(...args); };',
    '  return new Proxy(fn, {',
    '    get(_target, prop) {',
    "      if (prop === 'then') return undefined;",
    '      if (prop === Symbol.iterator) return function* excludedModuleStubIterator() {};',
    "      if (prop === Symbol.toPrimitive) return () => '';",
    "      if (prop === 'length') return 0;",
    '      return makeExcludedStub(String(prop));',
    '    },',
    '    apply(_target, _thisArg, args) { return call(...args); },',
    '    construct() { return undefined; },',
    '  });',
    '}',
    "const excludedModuleStub = makeExcludedStub('default');",
    'export default excludedModuleStub;',
  ];
  for (const name of names) {
    lines.push(`export const ${name} = makeExcludedStub(${JSON.stringify(name)});`);
  }
  lines.push('');
  return lines.join('\n');
}

const SPECIFIER_RE = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+|@\/[^'"]+)['"]/g;
const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json', '.css', '.scss'];

function resolveImportedFile(fromFile: string, specifier: string, repoRoot: string): string | null {
  const base = specifier.startsWith('@/')
    ? path.join(repoRoot, specifier.slice(2))
    : path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base];
  const ext = path.extname(base).toLowerCase();
  // `foo.service` is not a source extension — the file is `foo.service.ts`.
  if (!RESOLVE_EXTENSIONS.includes(ext)) {
    for (const extra of RESOLVE_EXTENSIONS) candidates.push(`${base}${extra}`);
    for (const extra of ['.ts', '.tsx', '.js']) candidates.push(path.join(base, `index${extra}`));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const STUB_REL = 'src/oss/excludedModuleStub.ts';
const JSON_STUB_REL = 'src/oss/excludedData.json';
const CSS_STUB_REL = 'src/oss/excluded.css';
const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.html', '.css', '.scss', '.md', '.sql', '.svg', '.txt', '.yml', '.yaml', '.example', '.env',
]);

function preserveCase(sample: string, replacement: string): string {
  if (sample === sample.toUpperCase()) return replacement.toUpperCase();
  if (sample[0] === sample[0]?.toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

const PUBLIC_RELEASE_CONTACT_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ['m.mirshahreza@son.ir', 'https://github.com/mirshahreza/AppEndO-Release/issues'],
  ['smtp.son.ir', 'smtp.example.com'],
];

/**
 * Drop personal contact details from the public snapshot.
 * A bare "@gmail.com" mention is Gmail SMTP help copy (no mailbox local-part) and is
 * rewritten so the export can succeed. Real addresses are left intact so the export
 * gate fails if one is still present.
 */
function scrubPublicReleaseContactDetails(text: string): string {
  let next = text;
  for (const [from, to] of PUBLIC_RELEASE_CONTACT_REPLACEMENTS) {
    if (next.includes(from)) next = next.replaceAll(from, to);
  }
  if (next.includes('@gmail.com')) {
    next = next.replace(/(^|[^A-Za-z0-9._%+-])@gmail\.com/g, '$1Gmail');
  }
  return next;
}

/** Rename private vertical tokens so kept source and the built bundle do not contain them. */
export function scrubPrivateVerticalTerms(text: string): string {
  return scrubPublicReleaseContactDetails(
    text
      .replace(/private-vertical/gi, (match) => preserveCase(match, 'portalx'))
      .replace(/vertical/gi, (match) => preserveCase(match, 'extx'))
      .replace(/محصول-خصوصی/g, 'پورتال')
      .replace(/محصول-خصوصی/g, 'پورتال'),
  );
}

function collectImportedExcludedFiles(repoRoot: string): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (absDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      const full = path.join(absDir, entry.name);
      const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (isOssPrivateVerticalPath(rel)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SOURCE_EXTENSIONS.has(ext)) continue;
      let text = '';
      try {
        text = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      SPECIFIER_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = SPECIFIER_RE.exec(text))) {
        const resolved = resolveImportedFile(full, match[1], repoRoot);
        if (!resolved) continue;
        const resolvedRel = path.relative(repoRoot, resolved).replace(/\\/g, '/');
        if (isOssPrivateVerticalPath(resolvedRel)) found.set(resolved, resolvedRel);
      }
    }
  };
  walk(repoRoot);
  return found;
}

function stubSpecifier(fromSnapshotFile: string, sourceRoot: string, stubRel: string): string {
  const rel = path.relative(path.dirname(fromSnapshotFile), path.join(sourceRoot, stubRel)).replace(/\\/g, '/');
  const withoutExt = rel.replace(/\.ts$/, '').replace(/\.json$/, '').replace(/\.css$/, '');
  return withoutExt.startsWith('.') ? withoutExt : `./${withoutExt}`;
}

function rewriteSnapshotImports(repoRoot: string, sourceRoot: string): void {
  const walk = (absDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!SOURCE_EXTENSIONS.has(ext)) continue;
      const rel = path.relative(sourceRoot, full).replace(/\\/g, '/');
      const original = path.join(repoRoot, rel);
      let text = '';
      try {
        text = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      let changed = false;
      const next = text.replace(SPECIFIER_RE, (fullMatch, spec: string) => {
        const resolved = resolveImportedFile(original, spec, repoRoot);
        if (!resolved || !isOssPrivateVerticalPath(path.relative(repoRoot, resolved))) return fullMatch;
        const resolvedExt = path.extname(resolved).toLowerCase();
        const stubRel = resolvedExt === '.json'
          ? JSON_STUB_REL
          : (resolvedExt === '.css' || resolvedExt === '.scss')
            ? CSS_STUB_REL
            : STUB_REL;
        const replacement = stubSpecifier(full, sourceRoot, stubRel);
        changed = true;
        return fullMatch.replace(spec, replacement);
      });
      if (changed) fs.writeFileSync(full, next, 'utf8');
    }
  };
  walk(sourceRoot);
}

/**
 * Public snapshots omit private vertical sources, but platform files still import them.
 * One neutral placeholder replaces those modules so the tree does not keep private paths.
 */
export function writeOssExcludedModuleStubs(repoRoot: string, sourceRoot: string): number {
  const imported = collectImportedExcludedFiles(repoRoot);
  const names = new Set<string>();
  for (const absPath of imported.keys()) {
    const ext = path.extname(absPath).toLowerCase();
    if (!SOURCE_EXTENSIONS.has(ext)) continue;
    let source = '';
    try {
      source = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }
    for (const name of collectStubExportNames(source).names) {
      names.add(scrubPrivateVerticalTerms(name));
    }
  }
  const stubAbs = path.join(sourceRoot, STUB_REL);
  fs.mkdirSync(path.dirname(stubAbs), { recursive: true });
  fs.writeFileSync(stubAbs, renderStub([...names].sort()), 'utf8');
  fs.writeFileSync(path.join(sourceRoot, JSON_STUB_REL), '{}\n', 'utf8');
  fs.writeFileSync(path.join(sourceRoot, CSS_STUB_REL), '', 'utf8');
  rewriteSnapshotImports(repoRoot, sourceRoot);
  return imported.size;
}

/** Rename leftover private tokens in kept snapshot files (comments, seeds, culture strings, routes). */
export function scrubOssSnapshotPrivateTerms(sourceRoot: string): number {
  let changed = 0;
  const walk = (absDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIR_NAMES.has(entry.name) || entry.name === 'dist') continue;
      if (entry.name === 'package-lock.json' || entry.name === 'npm-shrinkwrap.json' || entry.name.endsWith('.lock')) continue;
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      let text = '';
      try {
        text = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const next = scrubPrivateVerticalTerms(text);
      if (next !== text) {
        fs.writeFileSync(full, next, 'utf8');
        changed += 1;
      }
    }
  };
  walk(sourceRoot);
  return changed;
}
