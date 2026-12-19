import fs from 'node:fs';
import path from 'node:path';

export function isDeploySnapshotRoot(cwd: string): boolean {
  const manifest = path.join(cwd, 'MANIFEST.json');
  const packagesDir = path.join(cwd, 'packages');
  return fs.existsSync(manifest) && fs.existsSync(packagesDir) && fs.statSync(packagesDir).isDirectory();
}

/** Deploy root when cwd is the snapshot or its nested `source/` tree. */
export function findDeploySnapshotRoot(cwd: string): string | null {
  const normalized = path.resolve(cwd);
  if (isDeploySnapshotRoot(normalized)) return normalized;
  const parent = path.resolve(normalized, '..');
  if (isDeploySnapshotRoot(parent)) return parent;
  const grandparent = path.resolve(normalized, '../..');
  if (isDeploySnapshotRoot(grandparent)) return grandparent;
  return null;
}

export function resolveDeployRoot(cwd: string, explicit?: string): string {
  if (explicit) {
    const root = path.resolve(explicit);
    if (!fs.existsSync(path.join(root, 'MANIFEST.json'))) {
      throw new Error(`No MANIFEST.json in ${root}`);
    }
    return root;
  }
  const found = findDeploySnapshotRoot(cwd);
  if (!found) {
    throw new Error('Could not find a deploy snapshot (MANIFEST.json + packages/). Pass --root.');
  }
  return found;
}