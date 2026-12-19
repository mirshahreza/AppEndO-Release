import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findDeploySnapshotRoot, isDeploySnapshotRoot, resolveDeployRoot } from '../resolveDeployRoot';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

function scaffoldDeployRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-root-'));
  tempDirs.push(root);
  fs.mkdirSync(path.join(root, 'packages'), { recursive: true });
  fs.writeFileSync(path.join(root, 'MANIFEST.json'), '{}\n');
  fs.mkdirSync(path.join(root, 'source'), { recursive: true });
  fs.writeFileSync(path.join(root, 'source', 'package.json'), '{}\n');
  return root;
}

describe('resolveDeployRoot', () => {
  it('finds snapshot root from nested source cwd', () => {
    const root = scaffoldDeployRoot();
    const nested = path.join(root, 'source');
    expect(isDeploySnapshotRoot(nested)).toBe(false);
    expect(findDeploySnapshotRoot(nested)).toBe(root);
    expect(resolveDeployRoot(nested)).toBe(root);
  });

  it('finds snapshot root when cwd is the deploy root', () => {
    const root = scaffoldDeployRoot();
    expect(findDeploySnapshotRoot(root)).toBe(root);
  });
});