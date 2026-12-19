import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BACKGROUND_WORKERS_ENV,
  BACKGROUND_WORKERS_FLAG_PATH_ENV,
  WORKERS_DISABLED_FLAG_NAME,
  isBackgroundWorkersStartEnabled,
  isEnvDisablingBackgroundWorkers,
  resolveWorkersDisabledFlagPath,
} from '../workerStartGate';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

const makeDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-worker-gate-'));
  tempDirs.push(dir);
  return dir;
};

describe('workerStartGate', () => {
  it('is enabled by default when no env or flag is set', () => {
    const cwd = makeDir();
    expect(isBackgroundWorkersStartEnabled({ cwd, env: {} })).toBe(true);
  });

  it('treats 0 / off / false / disabled / no as a hard off that the flag cannot override', () => {
    const cwd = makeDir();
    for (const value of ['0', 'off', 'false', 'disabled', 'no', 'OFF', ' False ']) {
      const env = { [BACKGROUND_WORKERS_ENV]: value };
      expect(isEnvDisablingBackgroundWorkers(env)).toBe(true);
      expect(isBackgroundWorkersStartEnabled({ cwd, env })).toBe(false);
    }
  });

  it('is disabled while the flag file exists and enabled again after it is removed', () => {
    const cwd = makeDir();
    const flagPath = path.join(cwd, WORKERS_DISABLED_FLAG_NAME);
    fs.writeFileSync(flagPath, '');
    expect(isBackgroundWorkersStartEnabled({ cwd, env: {} })).toBe(false);
    fs.rmSync(flagPath);
    expect(isBackgroundWorkersStartEnabled({ cwd, env: {} })).toBe(true);
  });

  it('honors APPENDO_WORKERS_DISABLED_PATH', () => {
    const cwd = makeDir();
    const flagPath = path.join(cwd, 'custom-workers.off');
    fs.writeFileSync(flagPath, '1');
    const env = { [BACKGROUND_WORKERS_FLAG_PATH_ENV]: flagPath };
    expect(resolveWorkersDisabledFlagPath(cwd, env)).toBe(flagPath);
    expect(isBackgroundWorkersStartEnabled({ cwd, env })).toBe(false);
  });
});
