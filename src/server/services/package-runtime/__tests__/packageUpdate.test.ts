import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { computePackageArtifactHashFromZip } from '../../../../core/packages/packageArtifactHash';

/** Every SQL text sent to the database, in order. SQL containing FAIL is refused. */
const executed: string[] = [];
vi.mock('../../../../core/database/EdgeDbRouter', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createEdgeDbQueryExecutor: () => async (sql: string) => {
    if (/sys\.identity_columns|FROM .base_info/.test(sql)) return { data: [] };
    executed.push(sql.trim());
    if (sql.includes('FAIL')) throw new Error('refused by the database');
    return { data: [] };
  },
}));

// The parts of install and uninstall that write the platform's own tables; this test has no database.
const removeCatalog = vi.fn(async () => undefined);
vi.mock('../packageApiCatalogLifecycle.service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  removePackageApiCatalog: () => removeCatalog(),
}));
vi.mock('../packageHomePortalClaim.service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  uninstallPackageHomePortalClaim: async () => undefined,
}));
vi.mock('../packageNavigationPatch.service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  uninstallPackageNavigationPatch: async () => undefined,
}));
vi.mock('../../package/packageCultureKeysInstall.service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  uninstallPackageCultureKeys: async () => undefined,
}));
vi.mock('../extensionPlatformCapabilitiesInstall.service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  rollbackInstalledExtensionPlatformCapabilities: async () => undefined,
}));

type DbObject = { name: string; sql: string; uninstall?: string; rerunnable?: boolean };

type ZipOptions = { brokenApi?: boolean; id?: string; needs?: string };

function buildZip(version: string, dbObjects: DbObject[], options: ZipOptions = {}): Buffer {
  const zip = new AdmZip();
  const id = options.id ?? 'shop-core';
  const manifest = {
    $schemaVersion: '1.0',
    id,
    name: 'Shop',
    version,
    requiredAppVersion: '>=0.0.1',
    dependencies: options.needs ? [{ packageId: 'shop-core', versionRange: options.needs }] : [],
    capabilities: {
      apis: [{ id: `${id}.health`, method: 'GET', path: `/packages/${id}/health`, entry: 'edge/health.ts' }],
      ui_components: [],
      db_objects: dbObjects.map((item) => ({
        objectType: 'table',
        objectName: item.name,
        installScript: `db/install/${item.name}.sql`,
        ...(item.uninstall ? { uninstallScript: `db/uninstall/${item.name}.sql` } : {}),
        ...(item.rerunnable ? { rerunnable: true } : {}),
      })),
      mcp_servers: [],
    },
    overridePolicy: { apis: 'deny', ui_components: 'deny', db_objects: 'deny' },
    integrity: { algorithm: 'sha256', artifactHash: '0'.repeat(64) },
  };
  zip.addFile('package.json', Buffer.from(JSON.stringify(manifest)));
  if (!options.brokenApi) zip.addFile('edge/health.ts', Buffer.from('export default async () => ({ ok: true });'));
  for (const item of dbObjects) {
    zip.addFile(`db/install/${item.name}.sql`, Buffer.from(item.sql));
    if (item.uninstall) zip.addFile(`db/uninstall/${item.name}.sql`, Buffer.from(item.uninstall));
  }
  manifest.integrity.artifactHash = computePackageArtifactHashFromZip(zip);
  zip.updateFile('package.json', Buffer.from(JSON.stringify(manifest)));
  return zip.toBuffer();
}

const A: DbObject = { name: 'shop_a', sql: 'CREATE A', uninstall: 'DROP A' };
const B: DbObject = { name: 'shop_b', sql: 'CREATE B', uninstall: 'DROP B' };

let dir = '';
let cwd = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'package-update-'));
  cwd = process.cwd();
  process.chdir(dir);
  executed.length = 0;
  vi.resetModules();
});

afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(dir, { recursive: true, force: true });
});

async function start(versions: Array<[string, DbObject[], ZipOptions?]>) {
  const { uploadPackageArtifact } = await import('../../../../core/packages/PackageArtifactService');
  const lifecycle = await import('../packageLifecycle.service');
  lifecycle.resetDefaultPackageLifecycleCoordinator();
  for (const [version, dbObjects, options] of versions) {
    const upload = await uploadPackageArtifact(buildZip(version, dbObjects, options), `shop-${version}.zip`, 'admin');
    expect(upload.success, JSON.stringify(upload)).toBe(true);
  }
  return lifecycle.getDefaultPackageLifecycleCoordinator();
}

const installedFile = (suffix: string) => path.join(dir, 'packages-storage', 'installed', `shop-core.${suffix}.json`);
const state = () => JSON.parse(fs.readFileSync(installedFile('install-state'), 'utf8'));

describe('package update', () => {
  it('runs only the database scripts the new version adds', async () => {
    const lifecycle = await start([['1.0.0', [A]], ['1.1.0', [A, B]]]);
    expect(await lifecycle.install('shop-core', 'admin', { version: '1.0.0' })).toMatchObject({ success: true });
    expect(executed).toEqual(['CREATE A']);

    executed.length = 0;
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: true, version: '1.1.0' });
    expect(executed).toEqual(['CREATE B']);
  });

  it('runs a changed script only when the package marks it rerunnable, and names the others', async () => {
    const lifecycle = await start([
      ['1.0.0', [{ ...A, rerunnable: true }, B]],
      ['1.1.0', [{ ...A, sql: 'CREATE A2', rerunnable: true }, { ...B, sql: 'CREATE B2' }]],
    ]);
    await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
    executed.length = 0;
    const result = await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' });
    expect(executed).toEqual(['CREATE A2']);
    expect(result).toMatchObject({ success: true, changedDbScripts: ['db/install/shop_b.sql'] });
  });

  it('takes an install without a script record to have the scripts of its own version', async () => {
    const lifecycle = await start([['1.0.0', [A, { ...B, rerunnable: true }]], ['1.1.0', [A, { ...B, rerunnable: true }]]]);
    await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
    fs.rmSync(installedFile('db-scripts'));
    executed.length = 0;
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: true });
    // Earlier updates skipped every script, so a rerunnable one runs to be sure.
    expect(executed).toEqual(['CREATE B']);
  });

  it.each([
    ['a database script fails', [A, { ...B, sql: 'CREATE FAIL' }], {}],
    ['a later step fails after the scripts ran', [A, B], { brokenApi: true }],
  ] as Array<[string, DbObject[], { brokenApi?: boolean }]>)(
    'puts the previous version back and drops nothing when %s',
    async (_label, dbObjects, options) => {
      const lifecycle = await start([['1.0.0', [A]], ['1.1.0', dbObjects, options]]);
      await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
      await lifecycle.disable('shop-core', 'admin');
      executed.length = 0;

      const result = await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' });

      expect(result).toMatchObject({ success: false, operation: 'reinstall', restoredVersion: '1.0.0' });
      expect(executed.filter((sql) => sql.startsWith('DROP') || sql === 'CREATE A')).toEqual([]);
      expect(state()).toMatchObject({ status: 'installed', activeVersion: '1.0.0', enabled: false });
    },
  );

  it('runs no database script when going back to an earlier version or repairing', async () => {
    const lifecycle = await start([['1.0.0', [A]], ['1.1.0', [A, B]]]);
    await lifecycle.install('shop-core', 'admin', { version: '1.1.0' });
    executed.length = 0;
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: true });
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.0.0' })).toMatchObject({ success: true });
    expect(executed).toEqual([]);
  });

  it('can be tried again when removing the old version was interrupted', async () => {
    const lifecycle = await start([['1.0.0', [A]], ['1.1.0', [A, B]]]);
    await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
    removeCatalog.mockRejectedValueOnce(new Error('connection lost'));
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({
      success: false, error: 'connection lost',
    });
    expect(state()).toMatchObject({ status: 'installed', activeVersion: '1.0.0' });
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: true });
  });

  it('drops the tables of a failed first install, but not those an earlier uninstall kept', async () => {
    const lifecycle = await start([['1.0.0', [A]], ['1.1.0', [A, { ...B, sql: 'CREATE FAIL' }]]]);
    expect(await lifecycle.install('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: false });
    expect(executed).toContain('DROP A');
    expect(fs.existsSync(installedFile('db-scripts'))).toBe(false);

    await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
    const { DEFAULT_PACKAGE_UNINSTALL_REMOVE_SCOPE } = await import('../../../../shared/api/contracts/package/uninstall');
    await lifecycle.uninstall('shop-core', 'admin', {
      removeScope: { ...DEFAULT_PACKAGE_UNINSTALL_REMOVE_SCOPE, runDbUninstallScripts: false },
    });
    executed.length = 0;
    expect(await lifecycle.install('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: false });
    expect(executed.filter((sql) => sql.startsWith('DROP'))).toEqual([]);
  });

  it('updates a package another one needs, unless that one does not accept the new version', async () => {
    const lifecycle = await start([
      ['1.0.0', [A]], ['1.1.0', [A, B]], ['2.0.0', [A]],
      ['1.0.0', [], { id: 'shop-extra', needs: '>=1.0.0 <2.0.0' }],
    ]);
    await lifecycle.install('shop-core', 'admin', { version: '1.0.0' });
    const extra = await lifecycle.install('shop-extra', 'admin', { version: '1.0.0' });
    expect(extra, JSON.stringify(extra)).toMatchObject({ success: true });
    expect(await lifecycle.uninstall('shop-core', 'admin')).toMatchObject({ success: false, code: 'reverse_dependency_blocked' });

    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '1.1.0' })).toMatchObject({ success: true, version: '1.1.0' });
    expect(await lifecycle.reinstall('shop-core', 'admin', { version: '2.0.0' })).toMatchObject({
      success: false, code: 'reverse_dependency_blocked', details: ['shop-extra'],
    });
    expect(state()).toMatchObject({ status: 'installed', activeVersion: '1.1.0' });
  });
});
