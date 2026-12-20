import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPrecompressedDistCopied, copyDeployDistTree } from '../copyDeployDist';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

describe('copyDeployDistTree', () => {
  it('keeps prebuilt .gz and .br siblings', () => {
    const src = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-src-'));
    const destParent = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-dest-'));
    tempDirs.push(src, destParent);
    const assets = path.join(src, 'assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, 'app.js'), 'console.log(1)\n');
    fs.writeFileSync(path.join(assets, 'app.js.gz'), 'gz');
    fs.writeFileSync(path.join(assets, 'app.js.br'), 'br');
    const dest = path.join(destParent, 'dist');
    copyDeployDistTree(src, dest);
    expect(fs.readFileSync(path.join(dest, 'assets/app.js.gz'), 'utf8')).toBe('gz');
    expect(fs.readFileSync(path.join(dest, 'assets/app.js.br'), 'utf8')).toBe('br');
  });

  it('fails when a precompressed sibling was dropped', () => {
    const src = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-src-'));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-dest-'));
    tempDirs.push(src, dest);
    fs.mkdirSync(path.join(src, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(src, 'assets/app.js.br'), 'br');
    fs.mkdirSync(path.join(dest, 'assets'), { recursive: true });
    expect(() => assertPrecompressedDistCopied(src, dest)).toThrow(/precompressed/);
  });
});
