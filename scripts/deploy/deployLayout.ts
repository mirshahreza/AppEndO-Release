import fs from 'node:fs';
import path from 'node:path';

/**
 * private-vertical release trees run `node dist/server.cjs` from `source/` while
 * `packages/`, `MANIFEST.json`, and carried `packages-storage/` sit one level up.
 */
export function resolveDeploySettingsPath(deployRoot: string): string {
  const atRoot = path.join(deployRoot, 'settings.json');
  if (fs.existsSync(atRoot)) return atRoot;
  const nested = path.join(deployRoot, 'source', 'settings.json');
  if (fs.existsSync(nested)) return nested;
  return atRoot;
}

export function applyNestedDeployLayoutEnv(deployRoot: string): () => void {
  const storageAtRoot = path.join(deployRoot, 'packages-storage');
  const prevStorage = process.env.PACKAGE_STORAGE_ROOT;

  if (fs.existsSync(path.join(deployRoot, 'MANIFEST.json'))) {
    fs.mkdirSync(storageAtRoot, { recursive: true });
    process.env.PACKAGE_STORAGE_ROOT = storageAtRoot;
  }

  return () => {
    if (prevStorage === undefined) delete process.env.PACKAGE_STORAGE_ROOT;
    else process.env.PACKAGE_STORAGE_ROOT = prevStorage;
  };
}