import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdmZip from 'adm-zip';

const state = vi.hoisted(() => ({
  calls: [] as string[],
  hasSchema: false,
}));

const ensureInit = vi.hoisted(() => vi.fn(async () => {
  state.calls.push('init');
}));
const ensureFeatures = vi.hoisted(() => vi.fn(async () => {
  state.calls.push('features');
}));
const installPackage = vi.hoisted(() => vi.fn(async (packageId: string) => {
  state.calls.push(`install:${packageId}`);
  return { success: true, idempotent: false, deploymentStatus: 'applied' };
}));

vi.mock('../../../src/server/services/install/install.service', () => ({
  InstallService: class {
    saveDatabase = vi.fn(async () => ({ body: { success: true } }));
    initDatabase = vi.fn(async () => ({ body: { success: true } }));
    saveCapabilities = vi.fn(async () => ({ body: { success: true } }));
    configureAdmin = vi.fn(async () => ({ body: { success: true } }));
    skipEmail = vi.fn(async () => ({ body: { success: true } }));
  },
}));

vi.mock('../../../src/server/db/installSettingsStore', () => ({
  isInstallComplete: vi.fn(() => false),
  writeInstallSettings: vi.fn(),
}));

vi.mock('../../../src/core/packages/PackageFileStore', () => ({
  readInstallState: vi.fn(() => null),
  packageDirs: {
    root: '/tmp/appendo-pkg',
    artifacts: '/tmp/appendo-pkg/artifacts',
    manifests: '/tmp/appendo-pkg/manifests',
    installed: '/tmp/appendo-pkg/installed',
    deployments: '/tmp/appendo-pkg/deployments',
    objects: '/tmp/appendo-pkg/objects',
    runtimes: '/tmp/appendo-pkg/runtimes',
    dependencies: '/tmp/appendo-pkg/dependencies',
    events: '/tmp/appendo-pkg/events',
    locks: '/tmp/appendo-pkg/locks',
    tmp: '/tmp/appendo-pkg/tmp',
    snapshots: '/tmp/appendo-pkg/snapshots',
  },
}));

vi.mock('../../../src/core/packages/PackageArtifactService', () => ({
  uploadPackageArtifact: vi.fn(async () => ({ success: true, version: '1.0.0' })),
}));

vi.mock('../../../src/server/services/package-runtime/packageLifecycle.service', () => ({
  getDefaultPackageLifecycleCoordinator: () => ({
    install: installPackage,
    reinstall: installPackage,
    applyDeployment: vi.fn(async () => ({ success: true })),
  }),
}));

vi.mock('../../../src/server/db/controlPlaneInit', () => ({
  ensureControlPlaneInitialized: ensureInit,
}));

vi.mock('../../../src/server/db/ensureControlPlaneFeatureTables', () => ({
  ensureControlPlaneFeatureTables: ensureFeatures,
}));

vi.mock('../../../src/server/db/controlPlaneInstall', () => ({
  controlPlaneHasSchema: vi.fn(async () => state.hasSchema),
}));

vi.mock('../../../src/server/db/controlPlaneDatabase', () => ({
  readControlPlaneDatabaseSettings: vi.fn(() => ({
    provider: 'sqlserver',
    url: 'sqlserver://10.1.2.3:1433;database=AppEndO;user=sa;password=secret;encrypt=true;trustServerCertificate=true',
  })),
}));

vi.mock('../../../src/server/db/controlPlaneSequelize', () => ({
  closeControlPlaneSequelize: vi.fn(async () => undefined),
}));

vi.mock('../../../src/server/db/securitySettingsStore', () => ({
  getSecuritySettingsFromRuntime: vi.fn(() => ({
    accessTokenSecret: 'prod-access-secret',
    refreshTokenSecret: 'prod-refresh-secret',
  })),
  saveSecuritySettings: vi.fn(),
}));

vi.mock('../../../src/server/config/authSecrets', () => ({
  usesDefaultJwtSecrets: vi.fn(() => false),
}));

vi.mock('../../../src/server/services/settings/platformSettingsCache', () => ({
  isPlatformSettingsCacheInitialized: vi.fn(() => true),
  initializePlatformSettingsCache: vi.fn(async () => undefined),
  flushPlatformBlobWrites: vi.fn(async () => undefined),
}));

import { runDeployBootstrap } from '../../deploy/runDeployBootstrap';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

beforeEach(() => {
  state.calls.length = 0;
  ensureInit.mockClear();
  ensureFeatures.mockClear();
  installPackage.mockClear();
});

function writeBundledZip(packagesDir: string, packageId: string, dependencyIds: string[]): {
  packageId: string;
  fileName: string;
  sha256: string;
} {
  const fileName = `${packageId}-1.0.0.zip`;
  const zip = new AdmZip();
  zip.addFile('package.json', Buffer.from(JSON.stringify({
    id: packageId,
    version: '1.0.0',
    dependencies: dependencyIds.map((id) => ({ packageId: id })),
  })));
  const filePath = path.join(packagesDir, fileName);
  zip.writeZip(filePath);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  return { packageId, fileName, sha256 };
}

async function installVerticalProductLine(existingSchema: boolean): Promise<string> {
  state.hasSchema = existingSchema;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-first-boot-'));
  tempDirs.push(root);
  const packagesDir = path.join(root, 'packages');
  fs.mkdirSync(packagesDir, { recursive: true });
  const artifacts = [
    writeBundledZip(packagesDir, 'pack-c', []),
    writeBundledZip(packagesDir, 'private-vertical', ['pack-a']),
    writeBundledZip(packagesDir, 'pack-b', []),
    writeBundledZip(packagesDir, 'pack-a', []),
  ];
  fs.writeFileSync(path.join(root, 'MANIFEST.json'), `${JSON.stringify({
    packageArtifacts: artifacts,
  })}\n`);
  const settingsPath = path.join(root, 'settings.json');
  fs.writeFileSync(settingsPath, `${JSON.stringify({
    runtime: {
      nodeEnv: 'production',
      accessTokenSecret: 'prod-access-secret',
      refreshTokenSecret: 'prod-refresh-secret',
    },
    database: {
      provider: 'sqlserver',
      url: 'sqlserver://10.1.2.3:1433;database=AppEndO;user=sa;password=secret;encrypt=true;trustServerCertificate=true',
    },
    install: { pending: true },
  })}\n`);

  await runDeployBootstrap({
    deployRoot: root,
    settingsPath,
    secrets: {
      provider: 'sqlserver',
      host: '10.1.2.3',
      port: 1433,
      database: 'AppEndO',
      username: 'sa',
      password: 'secret',
      adminUsername: 'admin',
      adminEmail: 'admin@example.com',
      adminPassword: 'secret',
      nodeEnv: 'production',
    },
    postInstall: false,
    forcePostInstall: false,
    invokedFromServer: true,
  });
  return settingsPath;
}

describe('first boot package install', () => {
  it('creates the schema and feature tables before installing the bundled packages in dependency order on an empty database', async () => {
    const settingsPath = await installVerticalProductLine(false);
    expect(ensureInit).toHaveBeenCalledWith(settingsPath, {
      ensureSchema: true,
    });
    expect(ensureFeatures).toHaveBeenCalledWith(settingsPath);
    expect(state.calls).toEqual([
      'init',
      'features',
      'install:pack-c',
      'install:pack-b',
      'install:pack-a',
      'install:private-vertical',
    ]);
  });

  it('additive-syncs an existing schema and still installs the bundled packages in dependency order', async () => {
    const settingsPath = await installVerticalProductLine(true);
    expect(ensureInit).toHaveBeenCalledWith(settingsPath, {
      ensureSchema: true,
    });
    expect(ensureFeatures).toHaveBeenCalledWith(settingsPath);
    expect(state.calls).toEqual([
      'init',
      'features',
      'install:pack-c',
      'install:pack-b',
      'install:pack-a',
      'install:private-vertical',
    ]);
  });
});
