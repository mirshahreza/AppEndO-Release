import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ensureRuntimeSettings,
  isVerticalEtlEntrypoint,
  resolveEtlSettingsPath,
  writeSettingsObject,
} from '../settingsFile';

const tempDirs: string[] = [];

const makeDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-etl-settings-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ETL settings lookup', () => {
  it('recognises private-vertical ETL entrypoints', () => {
    expect(isVerticalEtlEntrypoint(['node', 'scripts/vertical-etl/mirror-legacy-pipeline-reference-data.ts'])).toBe(true);
    expect(isVerticalEtlEntrypoint(['node', 'scripts/vertical-phase1/etl/import-sample.ts'])).toBe(true);
    expect(isVerticalEtlEntrypoint(['node', 'dist/server.cjs'])).toBe(false);
  });

  it('prefers VERTICAL_SETTINGS_PATH, then the parent release settings.json', () => {
    const release = makeDir();
    const source = path.join(release, 'source');
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(release, 'settings.json'), '{"runtime":{"port":1}}\n');
    const explicit = path.join(makeDir(), 'explicit.json');
    fs.writeFileSync(explicit, '{"runtime":{"port":2}}\n');

    expect(resolveEtlSettingsPath(source, {})).toBe(path.join(release, 'settings.json'));
    expect(resolveEtlSettingsPath(source, { VERTICAL_SETTINGS_PATH: explicit })).toBe(explicit);
  });

  it('uses a release-root settings.json above source/ when the parent file is absent', () => {
    const root = makeDir();
    fs.writeFileSync(path.join(root, 'MANIFEST.json'), '{}\n');
    fs.mkdirSync(path.join(root, 'packages'));
    fs.writeFileSync(path.join(root, 'settings.json'), '{}\n');
    const source = path.join(root, 'release-sha', 'source');
    fs.mkdirSync(source, { recursive: true });

    expect(resolveEtlSettingsPath(source, {})).toBe(path.join(root, 'settings.json'));
  });

  it('does not create a stub settings.json from an ETL entrypoint', () => {
    const source = path.join(makeDir(), 'source');
    fs.mkdirSync(source);
    const missing = path.join(source, 'settings.json');
    const previous = process.argv;
    process.argv = ['node', 'scripts/vertical-etl/mirror-legacy-pipeline-reference-data.ts'];
    try {
      expect(() => ensureRuntimeSettings(missing)).toThrow(/do not create a settings\.json stub/);
      expect(() => writeSettingsObject(missing, { runtime: {} })).toThrow(/Refusing to create/);
      expect(fs.existsSync(missing)).toBe(false);
    } finally {
      process.argv = previous;
    }
  });
});
