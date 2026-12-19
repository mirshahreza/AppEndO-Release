import fs from 'node:fs';
import path from 'node:path';

export function listInstallStateFiles(installedDir: string): string[] {
  if (!fs.existsSync(installedDir)) return [];
  return fs.readdirSync(installedDir).filter((name) => name.endsWith('.install-state.json'));
}

/** Move a shipped or foreign install-state directory aside so package install runs for real. */
export function quarantineInstallStateDir(storageRoot: string, now = Date.now()): string | null {
  const installedDir = path.join(storageRoot, 'installed');
  if (listInstallStateFiles(installedDir).length === 0) return null;
  const dest = path.join(storageRoot, `installed.stale-${now}`);
  renameWithRetry(installedDir, dest);
  return dest;
}

/** On Windows a folder that was just written can be held for a moment (indexer, antivirus): retry briefly. */
function renameWithRetry(from: string, to: string, attempts = 5): void {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= attempts || (code !== 'EPERM' && code !== 'EBUSY')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * attempt);
    }
  }
}
