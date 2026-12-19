// Keeps the developer's settings.json safe while a CI script owns it.
//
// The SQL Server e2e and the prod startup check must write their own settings.json in the working folder:
// the server and several installers read ./settings.json directly (SETTINGS_PATH ignores
// APPENDO_SETTINGS_PATH), so a temp file alone would leave them on the developer's database.
// run-local.sh already backs the file up, but a direct run (for example a retry of one check) did not,
// and left the checkout on a CI database in production mode.
//
// protectDeveloperSettings() copies the current file to a backup and puts it back when the process
// ends: normally, after an error, on process.exit(), or on Ctrl+C / SIGTERM. Only a hard kill skips it;
// the backup then stays at the path it printed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * @param {string} settingsPath the settings.json the script is about to overwrite
 * @param {{ backupDir?: string, onSignal?: (signal: string) => void, log?: (line: string) => void }} [options]
 * @returns {{ backupPath: string | null, restore: () => void }}
 */
export function protectDeveloperSettings(settingsPath, options = {}) {
  const log = options.log ?? ((line) => console.log(line));
  const existed = fs.existsSync(settingsPath);
  let backupPath = null;
  if (existed) {
    const dir = options.backupDir ?? os.tmpdir();
    backupPath = path.join(dir, `appendo-developer-settings-${process.pid}-${Date.now()}.json`);
    fs.copyFileSync(settingsPath, backupPath);
    log(`[ci] Developer settings.json backed up to ${backupPath}; it is restored when this script ends.`);
  }

  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    if (backupPath) {
      fs.copyFileSync(backupPath, settingsPath);
      fs.rmSync(backupPath, { force: true });
    } else {
      fs.rmSync(settingsPath, { force: true });
    }
    process.off('exit', restore);
    for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, onSignal);
  };

  const onSignal = (signal) => {
    restore();
    if (options.onSignal) options.onSignal(signal);
    else process.exit(signal === 'SIGINT' ? 130 : 143);
  };

  process.on('exit', restore);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, onSignal);
  return { backupPath, restore };
}
