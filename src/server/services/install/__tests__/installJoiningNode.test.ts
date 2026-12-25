import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  hasSchema: true,
  prepare: vi.fn(),
  reset: vi.fn(),
}));

vi.mock('../../../db/controlPlaneInstall', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../db/controlPlaneInstall')>(),
  controlPlaneHasSchema: async () => mocks.hasSchema,
  prepareControlPlaneDatabase: mocks.prepare,
  resetControlPlaneSchema: mocks.reset,
}));
vi.mock('../../../utils/controlPlaneConnectivity', () => ({
  testControlPlaneConnectivity: async () => ({ status: 'connected', message: 'ok' }),
}));

import { InstallService } from '../install.service';

const database = {
  provider: 'postgresql' as const,
  host: 'db.example.com',
  port: 5432,
  database: 'AppEnd',
  username: 'app',
  password: 'test-only',
  overrideExistingObjects: true,
  seedSampleData: true,
};

describe('installing a node that joins an installation', () => {
  let workDir = '';
  let settingsPath = '';
  let service: InstallService;
  const readInstall = () => JSON.parse(fs.readFileSync(settingsPath, 'utf8')).install;

  beforeEach(() => {
    mocks.hasSchema = true;
    mocks.prepare.mockClear();
    mocks.reset.mockClear();
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-install-join-'));
    settingsPath = path.join(workDir, 'settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify({ install: { pending: true } }), 'utf8');
    service = new InstallService({ settingsPath });
    service.saveCapabilities({ capabilities: ['service'], nodeName: 'service-1' });
  });

  afterEach(() => {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it('never replaces or fills the tables, even when asked to', async () => {
    const saved = await service.saveDatabase(database);
    expect(saved.body.overrideExistingObjects).toBe(false);
    expect(saved.body.seedSampleData).toBe(false);

    await service.initDatabase();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(readInstall().databaseInitialized).toBe(true);
  });

  it('refuses a database without an installation, and SQLite', async () => {
    mocks.hasSchema = false;
    await expect(service.saveDatabase(database)).rejects.toThrow(/no AppEndO installation/);
    mocks.hasSchema = true;
    await expect(service.saveDatabase({ ...database, provider: 'sqlite', database: 'data/a.db' }))
      .rejects.toThrow(/SQLite/);
  });

  it('cannot change the cache, the admin account or email of the installation', async () => {
    await service.saveDatabase(database);
    await service.initDatabase();
    await expect(service.saveCache({ driver: 'memory' })).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.configureAdmin({
      username: 'admin', email: 'a@example.com', password: 'x', confirmPassword: 'x',
    })).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.saveEmail({
      smtpHost: 'h', smtpPort: 25, smtpUser: 'u', smtpPass: 'p', smtpFromEmail: 'a@example.com', smtpFromName: '', smtpSecure: false,
    })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('prepares the database again when the type changes to one that stands alone', async () => {
    await service.saveDatabase(database);
    await service.initDatabase();
    service.saveCapabilities({ capabilities: ['service', 'platform', 'worker'], nodeName: 'full-1' });
    expect(readInstall().databaseInitialized).toBe(false);
  });
});
