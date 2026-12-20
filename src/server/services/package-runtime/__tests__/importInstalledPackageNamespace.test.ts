import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { installedPackageDirCandidates, resolveInstalledPackageEntry } from '../importInstalledPackageNamespace';

describe('installed package lookup (#111)', () => {
  it('finds a dependency above the platform bundle when cwd has no node_modules', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'installed-pkg-'));
    const pkgRepo = path.join(root, 'pkg');
    const reactDom = path.join(pkgRepo, 'node_modules', 'react-dom');
    fs.mkdirSync(reactDom, { recursive: true });
    fs.writeFileSync(path.join(reactDom, 'package.json'), JSON.stringify({ name: 'react-dom', main: 'index.js' }));
    const cwd = path.join(pkgRepo, '.runtime');
    fs.mkdirSync(cwd);
    const entry = path.join(pkgRepo, 'node_modules', '@appendo', 'platform', 'dist', 'server.cjs');

    const candidates = installedPackageDirCandidates('react-dom', cwd, entry);
    expect(candidates[0]).toBe(path.join(cwd, 'node_modules', 'react-dom'));
    expect(candidates).toContain(reactDom);
    expect(candidates.some((dir) => dir.includes(`node_modules${path.sep}node_modules`))).toBe(false);
    expect(resolveInstalledPackageEntry('react-dom', candidates)).toBe(path.join(reactDom, 'index.js'));
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('names every folder it looked in when the package is missing', () => {
    expect(() => resolveInstalledPackageEntry('no-such-pkg', ['/a/node_modules/no-such-pkg', '/b/node_modules/no-such-pkg']))
      .toThrow(/\/a\/node_modules\/no-such-pkg, \/b\/node_modules\/no-such-pkg/);
  });
});
