import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertServerBundleOmitsLucideDynamic,
  loadBuiltServerBundle,
  serverBundleReferencesLucideDynamic,
} from '../../smoke-server-bundle';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('server bundle smoke', () => {
  it('rejects a bundle that requires lucide-react/dynamic', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-smoke-'));
    tempDirs.push(dir);
    const bundle = path.join(dir, 'server.cjs');
    fs.writeFileSync(bundle, "require('lucide-react/dynamic');\n");
    expect(serverBundleReferencesLucideDynamic(fs.readFileSync(bundle, 'utf8'))).toBe(true);
    expect(() => assertServerBundleOmitsLucideDynamic(bundle)).toThrow(/lucide-react\/dynamic/);
    expect(() => loadBuiltServerBundle(dir, bundle)).toThrow(/lucide-react\/dynamic/);
  });

  it('loads a bundle that does not reference the ESM-only subpath', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-smoke-'));
    tempDirs.push(dir);
    const bundle = path.join(dir, 'server.cjs');
    fs.writeFileSync(bundle, "console.log('server-bundle-ok');\n");
    loadBuiltServerBundle(dir, bundle);
    const result = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', bundle], {
      cwd: dir,
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('server-bundle-ok');
  });
});
