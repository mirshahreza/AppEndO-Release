import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveClientDistPath } from '../clientDistPath';

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-dist-'));
  dirs.push(dir);
  return dir;
};
const withClient = (dir: string): string => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>');
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('resolveClientDistPath', () => {
  it('serves <cwd>/dist when it holds the client', () => {
    const cwd = tempDir();
    withClient(path.join(cwd, 'dist'));
    const tarballDist = withClient(path.join(tempDir(), 'dist'));
    expect(resolveClientDistPath(cwd, path.join(tarballDist, 'server.cjs'))).toBe(path.join(cwd, 'dist'));
  });

  it('serves the client next to server.cjs when the working directory has none (platform tarball)', () => {
    const cwd = tempDir();
    const tarballDist = withClient(path.join(tempDir(), 'node_modules/@appendo/platform/dist'));
    expect(resolveClientDistPath(cwd, path.join(tarballDist, 'server.cjs'))).toBe(tarballDist);
  });

  it('falls back to <cwd>/dist when neither place has a client', () => {
    const cwd = tempDir();
    const elsewhere = tempDir();
    expect(resolveClientDistPath(cwd, path.join(elsewhere, 'server.cjs'))).toBe(path.join(cwd, 'dist'));
    expect(resolveClientDistPath(cwd, undefined)).toBe(path.join(cwd, 'dist'));
  });
});
