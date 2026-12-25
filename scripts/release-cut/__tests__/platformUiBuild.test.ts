import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decidePlatformUiBuild,
  hashPlatformUiInputs,
  listPlatformUiInputRels,
  platformUiBuildForceRequested,
  platformUiDistReuseBlocker,
  readPlatformUiBuildStamp,
  recompressReusedDist,
  reusedDistNeedsRecompress,
  writePlatformUiBuildStamp,
} from '../platformUiBuild';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

function touch(root: string, rel: string, body = 'x\n'): void {
  const abs = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}

function miniRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-build-'));
  tempDirs.push(root);
  touch(root, 'package-lock.json', '{"lockfileVersion":3}\n');
  touch(root, 'vite.config.ts', 'export default {}\n');
  touch(root, 'tsconfig.json', '{}\n');
  touch(root, 'index.html', '<div id="root"></div>\n');
  touch(root, 'scripts/vite/plugin.ts', 'export const plugin = 1;\n');
  touch(root, 'src/App.tsx', 'export function App(){return null}\n');
  touch(root, 'src/server/index.ts', 'export const server = 1;\n');
  touch(root, 'src/App.test.tsx', 'test\n');
  touch(root, 'public/assets/appendo/brand/appendo-app-icon-light.svg', '<svg></svg>\n');
  return root;
}

function readyDist(root: string): void {
  const js = path.join(root, 'dist', 'assets', 'app.js');
  fs.mkdirSync(path.dirname(js), { recursive: true });
  fs.writeFileSync(js, `${'a'.repeat(1200)}\n`);
  fs.writeFileSync(`${js}.gz`, 'gz');
  fs.writeFileSync(`${js}.br`, 'br');
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), '<html></html>\n');
}

describe('platform UI build cache', () => {
  it('hashes UI sources, vite config, and the lockfile, and ignores server-only files', () => {
    const root = miniRepo();
    const rels = listPlatformUiInputRels(root);
    expect(rels).toContain('src/App.tsx');
    expect(rels).toContain('vite.config.ts');
    expect(rels).toContain('package-lock.json');
    expect(rels).toContain('scripts/vite/plugin.ts');
    expect(rels).not.toContain('src/server/index.ts');
    expect(rels).not.toContain('src/App.test.tsx');
    const first = hashPlatformUiInputs(root, rels);
    touch(root, 'src/server/index.ts', 'export const server = 2;\n');
    expect(hashPlatformUiInputs(root)).toBe(first);
    touch(root, 'src/App.tsx', 'export function App(){return 1}\n');
    expect(hashPlatformUiInputs(root)).not.toBe(first);
    const afterUi = hashPlatformUiInputs(root);
    touch(root, 'package-lock.json', '{"lockfileVersion":3,"changed":true}\n');
    expect(hashPlatformUiInputs(root)).not.toBe(afterUi);
    const afterLock = hashPlatformUiInputs(root);
    touch(root, 'vite.config.ts', 'export default { build: {} }\n');
    expect(hashPlatformUiInputs(root)).not.toBe(afterLock);
  });

  it('reuses dist only when the hash matches and precompressed siblings exist', () => {
    const root = miniRepo();
    readyDist(root);
    const hash = hashPlatformUiInputs(root);
    expect(platformUiDistReuseBlocker(path.join(root, 'dist'))).toBeNull();
    expect(decidePlatformUiBuild({
      force: false,
      currentHash: hash,
      stampHash: hash,
      distBlocker: null,
    })).toEqual({ action: 'reuse', reason: 'UI sources, vite config, and lockfile unchanged' });
    expect(decidePlatformUiBuild({
      force: false,
      currentHash: hash,
      stampHash: 'other',
      distBlocker: null,
    }).action).toBe('rebuild');
    fs.rmSync(path.join(root, 'dist', 'assets', 'app.js.br'));
    const blocker = platformUiDistReuseBlocker(path.join(root, 'dist'));
    expect(blocker).toMatch(/precompressed/);
    expect(decidePlatformUiBuild({
      force: false,
      currentHash: hash,
      stampHash: hash,
      distBlocker: blocker,
    }).action).toBe('rebuild');
  });

  it('treats --force-ui-build as a rebuild', () => {
    expect(platformUiBuildForceRequested(['--force-ui-build'], {})).toBe(true);
    expect(platformUiBuildForceRequested([], { APPENDO_FORCE_UI_BUILD: '1' })).toBe(true);
    expect(platformUiBuildForceRequested([], {})).toBe(false);
    expect(decidePlatformUiBuild({
      force: true,
      currentHash: 'a',
      stampHash: 'a',
      distBlocker: null,
    })).toEqual({ action: 'rebuild', reason: '--force-ui-build' });
  });

  it('compresses a reused client again when it carried the fast CI compression', async () => {
    const root = miniRepo();
    readyDist(root);
    const js = path.join(root, 'dist', 'assets', 'app.js');
    fs.writeFileSync(js, 'const value = 1;\n'.repeat(500));
    writePlatformUiBuildStamp(root, 'hash', 'fast');
    expect(await recompressReusedDist(root, { APPENDO_PRECOMPRESS_FAST: '1' })).toBe(false);
    expect(await recompressReusedDist(root, {})).toBe(true);
    expect(zlib.brotliDecompressSync(fs.readFileSync(`${js}.br`)).equals(fs.readFileSync(js))).toBe(true);
    expect(readPlatformUiBuildStamp(root)).toEqual({ schema: 1, hash: 'hash', precompress: 'full' });
    expect(await recompressReusedDist(root, {})).toBe(false);
  });

  it('does not trust a build that does not say how it was compressed', () => {
    expect(reusedDistNeedsRecompress({ schema: 1, hash: 'hash' }, {})).toBe(true);
  });
});
