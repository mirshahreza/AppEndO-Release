import fs from 'node:fs';
import path from 'node:path';

const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/g;
const BARREL_EXPORT = /export\s*\{([^}]*)\}\s*from\s*['"]\.\/icons\/([a-z0-9-]+)\.m?js['"]/g;

/** Icon names a source file imports by name from `lucide-react`. Types are skipped. */
export function namedLucideImports(source: string): string[] {
  return [...source.matchAll(NAMED_IMPORT)].flatMap((match) => (match[1] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('type '))
    .map((part) => part.split(/\s+as\s+/)[0]!.trim()));
}

/** `Home` -> `house`: the package's index maps every exported name and alias to one icon file. */
export function lucideIconFileByExport(barrelSource: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const match of barrelSource.matchAll(BARREL_EXPORT)) {
    for (const part of (match[1] ?? '').split(',')) {
      const name = part.trim().split(/\s+as\s+/).at(-1);
      if (name) files.set(name, match[2]!);
    }
  }
  return files;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' || (entry.name === 'server' && path.basename(dir) === 'src') ? [] : sourceFiles(abs);
    }
    return /\.tsx?$/.test(entry.name) ? [abs] : [];
  });
}

/** Icon files the application names in code, as opposed to icons looked up by a stored name. */
export function collectAppLucideIcons(repoRoot: string): Set<string> {
  const barrel = path.join(repoRoot, 'node_modules', 'lucide-react', 'dist', 'esm', 'lucide-react.mjs');
  const byExport = lucideIconFileByExport(fs.readFileSync(barrel, 'utf8'));
  const icons = new Set<string>();
  for (const file of sourceFiles(path.join(repoRoot, 'src'))) {
    for (const name of namedLucideImports(fs.readFileSync(file, 'utf8'))) {
      const icon = byExport.get(name);
      if (icon) icons.add(icon);
    }
  }
  return icons;
}
