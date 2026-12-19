import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { protectDeveloperSettings } from '../ciDeveloperSettings.mjs';

const CI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELPER_URL = pathToFileURL(path.join(CI_DIR, 'ciDeveloperSettings.mjs')).href;

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-ci-settings-test-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('protectDeveloperSettings', () => {
  it('puts the developer file back after the CI script overwrote it', () => {
    const dir = tempDir();
    const settings = path.join(dir, 'settings.json');
    fs.writeFileSync(settings, '{"runtime":{"nodeEnv":"development"}}');
    const guard = protectDeveloperSettings(settings, { backupDir: dir, log: () => {} });
    fs.writeFileSync(settings, '{"runtime":{"nodeEnv":"production"}}');
    guard.restore();
    expect(fs.readFileSync(settings, 'utf8')).toBe('{"runtime":{"nodeEnv":"development"}}');
    expect(guard.backupPath && fs.existsSync(guard.backupPath)).toBe(false);
  });

  it('removes the CI file when there was no developer file', () => {
    const dir = tempDir();
    const settings = path.join(dir, 'settings.json');
    const guard = protectDeveloperSettings(settings, { backupDir: dir, log: () => {} });
    fs.writeFileSync(settings, '{"ci":true}');
    guard.restore();
    expect(fs.existsSync(settings)).toBe(false);
  });

  it('restores on process.exit, as when a check fails', () => {
    const dir = tempDir();
    const settings = path.join(dir, 'settings.json');
    fs.writeFileSync(settings, 'developer');
    const script = [
      `import fs from 'node:fs';`,
      `import { protectDeveloperSettings } from ${JSON.stringify(HELPER_URL)};`,
      `protectDeveloperSettings(${JSON.stringify(settings)}, { backupDir: ${JSON.stringify(dir)}, log: () => {} });`,
      `fs.writeFileSync(${JSON.stringify(settings)}, 'ci');`,
      'process.exit(1);',
    ].join('\n');
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script]);
    expect(result.status).toBe(1);
    expect(fs.readFileSync(settings, 'utf8')).toBe('developer');
  });
});

describe('CI scripts that write ./settings.json', () => {
  it.each(['measure-prod-ready.ts', 'mssql-product-e2e.ts'])('%s protects the developer file first', (file) => {
    const source = fs.readFileSync(path.join(CI_DIR, file), 'utf8');
    expect(source).toMatch(/protectDeveloperSettings\(settingsPath\);\s*\n\s*fs\.writeFileSync\(settingsPath,/);
  });
});
