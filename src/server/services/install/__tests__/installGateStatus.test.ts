import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { InstallService } from '../install.service';

describe('InstallService.getInstallGateStatus', () => {
  let workDir = '';

  afterEach(() => {
    if (workDir && fs.existsSync(workDir)) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('returns only install gate fields', async () => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-install-gate-'));
    const settingsPath = path.join(workDir, 'settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify({
      database: { host: 'db.internal', password: 'db-password' },
      email: { host: 'mail.internal', password: 'mail-password' },
      install: {
        pending: false,
        completed: true,
        completedAt: '2026-01-01T00:00:00.000Z',
      },
    }, null, 2), 'utf8');

    const service = new InstallService({ settingsPath });
    const result = await service.getInstallGateStatus();

    expect(result.body.success).toBe(true);
    expect(result.body.install.completed).toBe(true);
    // /api/boot sends this before sign-in: a new field here needs a decision (#327).
    expect(Object.keys(result.body).sort()).toEqual(['apiVersion', 'install', 'success']);
    expect(JSON.stringify(result.body)).not.toMatch(/internal|password/);
  });
});