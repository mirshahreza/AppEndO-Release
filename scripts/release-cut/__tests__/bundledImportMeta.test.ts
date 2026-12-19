import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import esbuild from 'esbuild';
import { createBundledImportMetaPlugin } from '../../server-bundle-import-meta';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('CJS server bundle import.meta', () => {
  it('resolves import.meta.url to the original source file instead of an empty URL', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'import-meta-'));
    tempDirs.push(dir);
    const sourceFile = path.join(dir, 'mod.ts');
    const outfile = path.join(dir, 'out.cjs');
    fs.writeFileSync(
      sourceFile,
      [
        "import { fileURLToPath } from 'node:url';",
        "import path from 'node:path';",
        'const file = fileURLToPath(import.meta.url);',
        'const dirName = import.meta.dirname;',
        `const expected = ${JSON.stringify(sourceFile)};`,
        'if (path.resolve(file) !== path.resolve(expected)) {',
        "  throw new Error('url ' + file + ' != ' + expected);",
        '}',
        'if (path.resolve(dirName) !== path.resolve(path.dirname(expected))) {',
        "  throw new Error('dirname ' + dirName);",
        '}',
        '',
      ].join('\n'),
    );

    await esbuild.build({
      entryPoints: [sourceFile],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      packages: 'external',
      define: {
        'import.meta.env.PROD': 'true',
        'import.meta.env.DEV': 'false',
      },
      plugins: [createBundledImportMetaPlugin()],
      logLevel: 'silent',
    });

    const bundled = fs.readFileSync(outfile, 'utf8');
    expect(bundled).not.toContain('fileURLToPath("")');

    const result = spawnSync(process.execPath, [outfile], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  });
});
