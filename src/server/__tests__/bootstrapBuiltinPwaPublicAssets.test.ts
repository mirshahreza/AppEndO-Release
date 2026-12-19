import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_PWA_ICON_MARKER,
  ensureBuiltinPwaPublicAssets,
  hasBuiltinPwaPublicAssets,
  listBuiltinPwaMarkerPaths,
  shouldInvokePwaAssetsNpmScript,
} from '../bootstrapBuiltinPwaPublicAssets';

const tempRoots: string[] = [];
const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
const execSyncMock = vi.fn();

vi.mock('node:child_process', () => ({
  execSync: (...args: unknown[]) => execSyncMock(...args),
}));

afterEach(() => {
  for (const root of tempRoots) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  tempRoots.length = 0;
  delete process.env.NODE_ENV;
  vi.clearAllMocks();
});

function mkDeployRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pwa-'));
  tempRoots.push(root);
  return root;
}

describe('hasBuiltinPwaPublicAssets', () => {
  it('detects icons under dist/ (production static root)', () => {
    const root = mkDeployRoot();
    const distMarker = path.join(root, 'dist', BUILTIN_PWA_ICON_MARKER);
    fs.mkdirSync(path.dirname(distMarker), { recursive: true });
    fs.writeFileSync(distMarker, '', 'utf8');

    expect(hasBuiltinPwaPublicAssets(root)).toBe(true);
    expect(listBuiltinPwaMarkerPaths(root)).toContain(distMarker);
  });

  it('detects icons under source/public/ (AppEndO-Release layout)', () => {
    const root = mkDeployRoot();
    const nested = path.join(root, 'source', 'public', BUILTIN_PWA_ICON_MARKER);
    fs.mkdirSync(path.dirname(nested), { recursive: true });
    fs.writeFileSync(nested, '', 'utf8');

    expect(hasBuiltinPwaPublicAssets(root)).toBe(true);
  });
});

describe('ensureBuiltinPwaPublicAssets', () => {
  beforeEach(() => {
    execSyncMock.mockReset();
  });

  it('does not run npm when package.json is missing (release root)', () => {
    const root = mkDeployRoot();
    process.env.NODE_ENV = 'production';

    ensureBuiltinPwaPublicAssets(root);

    expect(execSyncMock).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('skipping npm run pwa:assets'));
  });

  it('runs npm only in dev monorepo when icons are missing', () => {
    const root = mkDeployRoot();
    fs.writeFileSync(path.join(root, 'package.json'), '{}', 'utf8');
    process.env.NODE_ENV = 'development';

    expect(shouldInvokePwaAssetsNpmScript(root)).toBe(true);
    ensureBuiltinPwaPublicAssets(root);
    expect(execSyncMock).toHaveBeenCalledWith('npm run pwa:assets', expect.objectContaining({ cwd: root }));
  });
});