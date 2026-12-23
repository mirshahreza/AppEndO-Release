/**
 * Names that a package source uses without importing or declaring them. Such a name throws
 * ReferenceError when the code runs, and esbuild bundles it without a word (#116).
 *
 * Runs the platform's tsc on the package's own files without resolving imports, so the package needs
 * no installed dependencies, and keeps only "Cannot find name".
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export type UndefinedNameFinding = { file: string; line: number; name: string };

/** Browser APIs missing from TypeScript's DOM lib, and CommonJS names that a server module has. */
const ALLOWED_NAMES: ReadonlySet<string> = new Set([
  'ImageCapture', 'SpeechRecognition', '__dirname', '__filename',
]);

const CANNOT_FIND_NAME = /^(.+?)\((\d+),\d+\): error TS(?:2304|2552): Cannot find name '([^']+)'/;

export function parseUndefinedNames(output: string): UndefinedNameFinding[] {
  return output.split(/\r?\n/).flatMap((line) => {
    const match = CANNOT_FIND_NAME.exec(line);
    if (!match || ALLOWED_NAMES.has(match[3])) return [];
    return [{ file: match[1].replace(/\\/g, '/'), line: Number(match[2]), name: match[3] }];
  });
}

/** Global declarations the package ships (`*.d.ts`), so names they declare are known. */
function collectDeclarationFiles(directory: string, relative = ''): string[] {
  return fs.readdirSync(path.join(directory, relative), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') return [];
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) return collectDeclarationFiles(directory, child);
    return entry.name.endsWith('.d.ts') ? [child] : [];
  });
}

export function findUndefinedNames(repoDir: string, files: readonly string[]): UndefinedNameFinding[] {
  if (files.length === 0) return [];
  const compiler = path.join(path.dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin/tsc');
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-undefined-names-'));
  try {
    const project = path.join(configDir, 'tsconfig.json');
    fs.writeFileSync(project, JSON.stringify({
      compilerOptions: {
        noEmit: true,
        noResolve: true,
        allowJs: true,
        checkJs: true,
        skipLibCheck: true,
        strict: false,
        jsx: 'react-jsx',
        module: 'esnext',
        moduleResolution: 'bundler',
        target: 'es2023',
        lib: ['es2023', 'dom', 'dom.iterable', 'webworker.importscripts'],
        types: [],
      },
      files: [...files, ...collectDeclarationFiles(repoDir)].map((file) => path.join(repoDir, file)),
    }));
    const run = spawnSync(process.execPath, [compiler, '-p', project, '--pretty', 'false'], {
      cwd: repoDir,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    // tsc reports type errors through its exit code; only a run that produced no report at all is a failure.
    if (run.error || (run.status !== 0 && !run.stdout.includes('error TS'))) {
      throw new Error(`The undefined-name check could not run: ${run.error?.message ?? (run.stderr || run.stdout)}`);
    }
    return parseUndefinedNames(run.stdout);
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
}
