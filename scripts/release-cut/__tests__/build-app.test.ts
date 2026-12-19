import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { planBuildApp } from '../../build-app';
import { hashPlatformUiInputs, writePlatformUiBuildStamp } from '../platformUiBuild';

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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-app-'));
  tempDirs.push(root);
  touch(root, 'package-lock.json', '{"lockfileVersion":3}\n');
  touch(root, 'vite.config.ts', 'export default {}\n');
  touch(root, 'tsconfig.json', '{}\n');
  touch(root, 'index.html', '<div id="root"></div>\n');
  touch(root, 'scripts/vite/plugin.ts', 'export const plugin = 1;\n');
  touch(root, 'src/App.tsx', 'export function App(){return null}\n');
  touch(root, 'public/assets/appendo/brand/appendo-app-icon-light.svg', '<svg></svg>\n');
  const js = path.join(root, 'dist', 'assets', 'app.js');
  fs.mkdirSync(path.dirname(js), { recursive: true });
  fs.writeFileSync(js, `${'a'.repeat(1200)}\n`);
  fs.writeFileSync(`${js}.gz`, 'gz');
  fs.writeFileSync(`${js}.br`, 'br');
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), '<html></html>\n');
  return root;
}

describe('build-app plan', () => {
  it('reuses UI when stamp and dist match inputs', () => {
    const root = miniRepo();
    const hash = hashPlatformUiInputs(root);
    writePlatformUiBuildStamp(root, hash);
    expect(planBuildApp(root, [], {})).toEqual({
      action: 'reuse-ui',
      reason: 'UI sources, vite config, and lockfile unchanged',
    });
  });

  it('full build when stamp missing or force flag set', () => {
    const root = miniRepo();
    expect(planBuildApp(root, [], {}).action).toBe('full');
    const hash = hashPlatformUiInputs(root);
    writePlatformUiBuildStamp(root, hash);
    expect(planBuildApp(root, ['--force-ui-build'], {}).action).toBe('full');
  });
});