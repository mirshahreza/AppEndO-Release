import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../platform/platformRuntimeConfig.service', () => ({ getPlatformRuntimeConfig: async () => ({ version: 'v1' }) }));
vi.mock('../../platform/platformCultureSettings.service', () => ({
  getDefaultPlatformCultureSettingsService: () => ({ getCultures: () => ({ body: {} }) }),
}));
vi.mock('../../platform/platformWebFonts.service', () => ({ getDefaultPlatformWebFontsService: () => ({ listFonts: () => ({ fonts: [] }) }) }));
vi.mock('../../platform/platformCultureTranslations.service', () => ({
  readCultureTranslationsBootMeta: () => ({ revision: '1', cultureOverrides: {} }),
}));
vi.mock('../../pwa.service', () => ({ PwaService: class { readConfig() { return {}; } } }));
vi.mock('../../feedback/feedback.service', () => ({ FeedbackService: class { async getBootPolicy() { return {}; } } }));
vi.mock('../../routeLoading/routeLoading.service', () => ({ RouteLoadingService: class { getConfig() { return {}; } } }));
vi.mock('../../../db/studioToolsSettingsStore', () => ({ getPlatformStudioToolsConfig: () => ({}) }));
vi.mock('../../../domain/package-domain/installStateRepository', () => ({ getEnabledInstalledVersionsMap: () => new Map() }));
vi.mock('../../package-runtime/packageCultureTranslations.service', () => ({ packageCultureTranslationsTag: () => 't' }));
vi.mock('../../package-runtime/packageSurfaceContributions.service', () => ({
  collectPackageSurfaceContributions: () => ({ personalShortcuts: [], publicPages: [] }),
}));

import { BootService } from '../boot.service';
import { resetBootPayloadCacheForTests } from '../bootPayloadCache';

/** #327 — /api/boot answers before sign-in, so its install part is the gate and nothing from the install drafts. */
describe('install part of /api/boot', () => {
  let workDir = '';
  beforeEach(() => { workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-boot-install-')); });
  afterEach(() => {
    resetBootPayloadCacheForTests();
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it('has only success, apiVersion and install', async () => {
    const settingsPath = path.join(workDir, 'settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify({
      database: { host: 'db.internal', password: 'db-password' },
      email: { host: 'mail.internal', password: 'mail-password' },
      install: { pending: true, completed: false },
    }));
    const { install } = await new BootService(settingsPath).getAnonymousBoot();
    expect(Object.keys(install).sort()).toEqual(['apiVersion', 'install', 'success']);
    expect(JSON.stringify(install)).not.toMatch(/internal|password/);
  });
});
