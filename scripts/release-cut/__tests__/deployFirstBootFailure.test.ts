import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const runDeployBootstrap = vi.hoisted(() => vi.fn());

vi.mock('../../deploy/runDeployBootstrap', () => ({
  runDeployBootstrap,
}));

import { runServerFirstBootBootstrap } from '../../../src/server/setup/deployServerBoot';

const tempDirs: string[] = [];
const originalCwd = process.cwd();
const originalEnv = { ...process.env };

afterEach(() => {
  process.chdir(originalCwd);
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
  runDeployBootstrap.mockReset();
});

describe('first boot failure', () => {
  it('stays install-pending and reports the package error instead of exiting', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-fail-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'packages'), { recursive: true });
    fs.writeFileSync(path.join(root, 'MANIFEST.json'), '{}\n');
    const settingsPath = path.join(root, 'settings.json');
    fs.writeFileSync(settingsPath, `${JSON.stringify({ install: { pending: true } })}\n`);
    process.chdir(root);
    process.env.APPENDO_DB_HOST = '10.1.2.3';
    process.env.APPENDO_DB_NAME = 'AppEndO';
    process.env.APPENDO_DB_USER = 'sa';
    process.env.APPENDO_DB_PASSWORD = 'secret';
    process.env.APPENDO_ADMIN_USERNAME = 'admin';
    process.env.APPENDO_ADMIN_EMAIL = 'admin@example.com';
    process.env.APPENDO_ADMIN_PASSWORD = 'first-boot-password';

    const failure = new Error("Package foundation seed failed: Invalid object name 'dbo.base_info_title_path'.");
    runDeployBootstrap.mockRejectedValue(failure);
    const errors: string[] = [];
    const errorSpy = vi.spyOn(console, 'error').mockImplementation((message?: unknown) => {
      errors.push(String(message));
    });

    try {
      await expect(runServerFirstBootBootstrap(settingsPath)).resolves.toBe('pending');
    } finally {
      errorSpy.mockRestore();
    }

    expect(runDeployBootstrap).toHaveBeenCalledTimes(1);
    expect(errors.join('\n')).toContain('dbo.base_info_title_path');
    expect(errors.join('\n')).toContain('will not exit');
    expect(errors.join('\n')).not.toContain('Production boot blocked');
  });
});
