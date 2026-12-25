import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Sequelize } from 'sequelize';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('../controlPlaneSequelize', async (importOriginal) => ({
  ...await importOriginal<typeof import('../controlPlaneSequelize')>(),
  getControlPlaneSequelize: () => db.current,
}));

import { assertJwtSecretsForBoot, getAuthSecrets, loadAuthSecrets, resetAuthSecretsForTests, usesDefaultJwtSecrets } from '../../config/authSecrets';
import { getPlatformBlobSection, upsertPlatformBlobSection } from '../../domain/settings/platformBlobSectionRepository';
import { getCredentialVaultModel } from '../../domain/security/credentialVault/credentialVaultSequelizeModel';
import { exportAllPlatformBlobs, importLegacyPlatformPayload } from '../../services/settings/platformTransfer.service';
import { initializePlatformSettingsCache, reloadPlatformSettingsCacheFromDatabase } from '../../services/settings/platformSettingsCache';
import { readPlatformSecuritySettings, updatePlatformSecuritySettings } from '../../services/settings/settingsScope.service';
import { createSqliteControlPlane } from '../../test/sqliteControlPlane';
import { loadSecuritySettings } from '../securitySettingsStore';

const plane = createSqliteControlPlane();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-security-settings-'));
let sequelize: Sequelize;

const secrets = (name: string) => ({
  accessTokenSecret: `access-${name}`.padEnd(40, 'a'),
  refreshTokenSecret: `refresh-${name}`.padEnd(40, 'r'),
});

const settingsFile = (runtime: Record<string, unknown>): string => {
  const file = path.join(dir, `settings-${Math.random()}.json`);
  fs.writeFileSync(file, JSON.stringify({ runtime }));
  return file;
};

/** A server start: nothing in memory, everything from the database and the file. */
const start = async (file: string): Promise<void> => {
  resetAuthSecretsForTests();
  await reloadPlatformSettingsCacheFromDatabase();
  await loadSecuritySettings(file);
};

const storedText = async (): Promise<string> => JSON.stringify([
  await getPlatformBlobSection('security'),
  await getCredentialVaultModel(sequelize).findAll({ raw: true }),
]);

describe('session signing secrets (#327 L6)', () => {
  const plainFile = settingsFile({});

  beforeAll(async () => {
    sequelize = plane.connect();
    db.current = sequelize;
    await plane.createTables(sequelize);
    await getCredentialVaultModel(sequelize).sync();
  }, 120_000);

  afterAll(async () => {
    await plane.remove();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    vi.stubEnv('APPENDO_CREDENTIAL_MASTER_KEY', 'ab'.repeat(32));
    await getCredentialVaultModel(sequelize).destroy({ where: {} });
    await upsertPlatformBlobSection('security', {}, null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetAuthSecretsForTests();
  });

  it('move from the settings row to the vault once, and stay the same', async () => {
    const old = secrets('old');
    await upsertPlatformBlobSection('security', old, null);
    await start(plainFile);
    expect(getAuthSecrets()).toEqual(old);
    expect((await getPlatformBlobSection('security'))?.value).toEqual({});
    expect(await storedText()).not.toContain(old.accessTokenSecret);

    await start(plainFile);
    expect(getAuthSecrets()).toEqual(old);
  });

  it('come from settings.json at the first start, and a rotation is kept after that', async () => {
    const file = settingsFile(secrets('file'));
    await start(file);
    expect(getAuthSecrets()).toEqual(secrets('file'));

    const next = secrets('rotated');
    await updatePlatformSecuritySettings(next, null);
    expect(getAuthSecrets()).toEqual(next);
    await start(file);
    expect(getAuthSecrets()).toEqual(next);
  });

  it('are never stored while they are placeholders', async () => {
    await start(plainFile);
    expect(usesDefaultJwtSecrets()).toBe(true);
    expect(await getCredentialVaultModel(sequelize).count()).toBe(0);
  });

  it('stay in the settings row in development without a master key, because the vault key comes from them', async () => {
    vi.stubEnv('APPENDO_CREDENTIAL_MASTER_KEY', '');
    const dev = secrets('dev');
    await upsertPlatformBlobSection('security', dev, null);
    await start(plainFile);
    expect(getAuthSecrets()).toEqual(dev);
    expect(await getCredentialVaultModel(sequelize).count()).toBe(0);

    vi.stubEnv('NODE_ENV', 'production');
    await expect(start(plainFile)).rejects.toThrow('APPENDO_CREDENTIAL_MASTER_KEY is required in production');
  });

  it('are neither shown, exported nor imported', async () => {
    const blobs = ['ai', 'cache', 'platformCultures', 'platformCultureTranslations', 'platformWebFonts', 'platformFeedback',
      'platformRouteLoading', 'platformStudioTools', 'identity-providers', 'scheduler', 'git'] as const;
    await initializePlatformSettingsCache(Object.fromEntries(blobs.map((key) => [key, {}])));
    const live = secrets('live');
    loadAuthSecrets(live);
    expect(JSON.stringify(readPlatformSecuritySettings())).not.toContain('acce');
    expect(Object.keys((await exportAllPlatformBlobs()).sections)).not.toContain('security');
    await importLegacyPlatformPayload({ security: secrets('attacker'), git: {} }, null);
    expect((await getPlatformBlobSection('security'))?.value).toEqual({});
  });

  it('must be long and different', async () => {
    loadAuthSecrets(secrets('live'));
    await expect(updatePlatformSecuritySettings({ accessTokenSecret: 'short' }, null)).rejects.toMatchObject({ statusCode: 400 });
    const same = 'x'.repeat(40);
    await expect(updatePlatformSecuritySettings({ accessTokenSecret: same, refreshTokenSecret: same }, null)).rejects.toMatchObject({ statusCode: 400 });
    loadAuthSecrets({ accessTokenSecret: 'a'.repeat(31), refreshTokenSecret: 'b'.repeat(40) });
    expect(() => assertJwtSecretsForBoot(true)).toThrow(/at least 32/);
  });
});
