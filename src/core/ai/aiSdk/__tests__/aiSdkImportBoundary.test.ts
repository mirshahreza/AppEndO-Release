import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * #31 Phase 1 guard — the AI SDK enters through one thin adapter.
 *
 * 1. Only `src/core/ai/aiSdk/**` imports `ai` or `@ai-sdk/*`.
 * 2. Nothing imports `@ai-sdk/gateway`, and the adapter never calls a gateway.
 * 3. The adapter never passes a string model id: in the AI SDK a string with no provider is
 *    routed to the paid Vercel AI Gateway. Models are built from an explicit provider.
 */
const ROOT = process.cwd();
const ADAPTER_DIR = 'src/core/ai/aiSdk/';
const SCANNED_ROOTS = ['src', 'scripts', 'tools'];

const IMPORT_PATTERN = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)['"]((?:ai|@ai-sdk\/[^'"/]+)(?:\/[^'"]*)?)['"]/gm;

const listSourceFiles = (dir: string): string[] => {
  const absolute = path.join(ROOT, dir);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === 'generated' ? [] : listSourceFiles(relative);
    }
    return /\.(ts|tsx|mts|cts|js|mjs)$/.test(entry.name) ? [relative] : [];
  });
};

const sourceFiles = SCANNED_ROOTS.flatMap(listSourceFiles);

const importsOf = (file: string): string[] => {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return [...text.matchAll(IMPORT_PATTERN)].map((match) => match[1]!);
};

describe('#31 AI SDK import boundary', () => {
  it('scans the source tree', () => {
    expect(sourceFiles.length).toBeGreaterThan(100);
  });

  it('imports `ai` and `@ai-sdk/*` only inside the adapter', () => {
    const outside = sourceFiles
      .filter((file) => !file.startsWith(ADAPTER_DIR))
      .flatMap((file) => importsOf(file).map((specifier) => `${file} → ${specifier}`));
    expect(outside).toEqual([]);
  });

  it('never imports `@ai-sdk/gateway`', () => {
    const gateway = sourceFiles.flatMap((file) => importsOf(file)
      .filter((specifier) => specifier.startsWith('@ai-sdk/gateway'))
      .map((specifier) => `${file} → ${specifier}`));
    expect(gateway).toEqual([]);
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    const declared = ['dependencies', 'devDependencies', 'optionalDependencies']
      .flatMap((field) => Object.keys(manifest[field] ?? {}))
      .filter((name) => name === '@ai-sdk/gateway');
    expect(declared).toEqual([]);
  });

  it('never passes a string model id or calls a gateway in the adapter', () => {
    const offenders = sourceFiles
      .filter((file) => file.startsWith(ADAPTER_DIR) && !file.includes('/__tests__/'))
      .flatMap((file) => {
        const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
        return [
          ...(/\bmodel\s*:\s*['"`]/.test(text) ? [`${file}: string model id`] : []),
          ...(/\bgateway\s*\(/.test(text) ? [`${file}: gateway(...)`] : []),
        ];
      });
    expect(offenders).toEqual([]);
  });
});
