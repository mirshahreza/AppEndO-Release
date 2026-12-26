import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getEnabledInstalledVersionsMap, isPluginRuntimeEnabled, writeInstallState } from '../installStateRepository';
import type { InstallStateV1 } from '../types';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-install-state-'));
beforeAll(() => { vi.stubEnv('PACKAGE_STORAGE_ROOT', root); });
afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

const state = (packageId: string, patch: Partial<InstallStateV1> = {}) => (
  { packageId, status: 'installed', activeVersion: '1.0.0', enabled: true, history: [], ...patch } as unknown as InstallStateV1
);

it('reads an unchanged state file once and sees every change, also one another process made (#326)', () => {
  writeInstallState(state('a'));
  writeInstallState(state('b'));
  expect([...getEnabledInstalledVersionsMap()]).toEqual([['a', '1.0.0'], ['b', '1.0.0']]);

  const read = vi.spyOn(fs, 'readFileSync');
  getEnabledInstalledVersionsMap();
  expect(isPluginRuntimeEnabled('a')).toBe(true);
  expect(read).not.toHaveBeenCalled();
  read.mockRestore();

  writeInstallState(state('a', { activeVersion: '1.0.1' }));
  expect(getEnabledInstalledVersionsMap().get('a')).toBe('1.0.1');

  // Written past this module, the way another node does it: a new file moved over the old one.
  const file = path.join(root, 'installed', 'b.install-state.json');
  fs.writeFileSync(`${file}.new`, JSON.stringify(state('b', { activeVersion: '1.0.2' })));
  fs.renameSync(`${file}.new`, file);
  expect(getEnabledInstalledVersionsMap().get('b')).toBe('1.0.2');

  fs.rmSync(file);
  expect(isPluginRuntimeEnabled('b')).toBe(false);
});
