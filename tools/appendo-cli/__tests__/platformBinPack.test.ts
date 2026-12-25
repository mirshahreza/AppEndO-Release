import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computePackageArtifactHashFromZip } from '../../../src/core/packages/packageArtifactHash';
import { buildPackageZipBuffer } from '../../../src/core/packages/testkit/packageZipBuilder';
import { validateManifest } from '../../../src/core/packages/PackageManifestValidator';
import { stagePlatformAgentKit } from '../src/publishPlatform';

const repoRoot = path.resolve(__dirname, '../../..');
const bin = path.join(repoRoot, 'tools/platform-package/bin/appendo-platform.mjs');

const write = (file: string, text: string): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

describe('appendo-platform pack (#111)', () => {
  it('writes an installable zip with server modules, own files and a valid manifest', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-'));
    write(path.join(pkg, 'appendo.package.json'), JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '1.2.3',
      requiredAppVersion: '>=0.0.1',
      serverModules: [{ id: 'main', source: 'server/main.ts' }],
      migrationsDir: 'db',
    }));
    write(path.join(pkg, 'server/main.ts'), [
      "import { logger } from 'appendo-host:src/core/logging/Logger.ts';",
      'export const publicApiRules = [];',
      'export function mount(): void { void logger; }',
    ].join('\n'));
    write(path.join(pkg, 'db/install/a.sqlserver.sql'), 'SELECT 1;');

    const result = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);

    const zip = new AdmZip(path.join(pkg, 'dist/demo-1.2.3.zip'));
    const names = zip.getEntries().map((entry) => entry.entryName).sort();
    expect(names).toEqual(['db/install/a.sqlserver.sql', 'package.json', 'server/main.cjs']);
    const manifest = JSON.parse(zip.readAsText('package.json'));
    const validation = validateManifest(manifest);
    expect(validation.errors).toEqual([]);
    expect(manifest.capabilities.server_modules).toEqual([{ id: 'main', entry: 'server/main.cjs' }]);
    expect(manifest.integrity.artifactHash).toBe(computePackageArtifactHashFromZip(zip));
    expect(zip.readAsText('server/main.cjs')).toContain('require("appendo-host:src/core/logging/Logger.ts")');
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 60_000);

  it('ships cultureDir as culture/<bundleId>.json and refuses a file that is not a key map', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-culture-'));
    write(path.join(pkg, 'appendo.package.json'), JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      requiredAppVersion: '>=0.0.1',
      serverModules: [{ id: 'main', source: 'server/main.ts' }],
      cultureDir: 'translations',
    }));
    write(path.join(pkg, 'server/main.ts'), 'export function mount(): void {}');
    write(path.join(pkg, 'translations/us.json'), '\uFEFF{"demo.title":"Demo"}');
    write(path.join(pkg, 'translations/iq.json'), '{"demo.title":"تجربة"}');

    const ok = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(ok.status, ok.stderr).toBe(0);
    const zip = new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip'));
    expect(zip.getEntries().map((entry) => entry.entryName).filter((name) => name.startsWith('culture/')).sort())
      .toEqual(['culture/iq.json', 'culture/us.json']);
    expect(JSON.parse(zip.readAsText('culture/us.json'))).toEqual({ 'demo.title': 'Demo' });
    expect(JSON.parse(zip.readAsText('package.json')).integrity.artifactHash).toBe(computePackageArtifactHashFromZip(zip));

    write(path.join(pkg, 'translations/ir.json'), '{"demo.count":3}');
    const bad = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain('translations/ir.json must be a map of translation key to text');
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 60_000);

  it('ships portals, navigations, Designer pages and Data API files in a valid manifest', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-portal-'));
    write(path.join(pkg, 'appendo.package.json'), JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      requiredAppVersion: '>=0.0.1',
      serverModules: [{ id: 'main', source: 'server/main.ts' }],
      portals: [{ segment: 'demo', file: 'portal/demo.json' }],
      navigations: [{ id: 'demo', file: 'navigation/demo.json' }],
      designerPages: [{ path: 'general/demo-list', file: 'designer/demo-list.json' }],
      edgeModels: [{ id: 'em_demo', file: 'data/em_demo.json' }],
      edgeApis: [{ id: 'ea_demo', file: 'data/ea_demo.json' }],
    }));
    write(path.join(pkg, 'server/main.ts'), 'export function mount(): void {}');
    write(path.join(pkg, 'portal/demo.json'), JSON.stringify({ segment: 'demo', pages: [] }));
    write(path.join(pkg, 'navigation/demo.json'), JSON.stringify({ id: 'demo', groups: [] }));
    write(path.join(pkg, 'designer/demo-list.json'), JSON.stringify({ document: { nodes: {} } }));
    write(path.join(pkg, 'data/em_demo.json'), JSON.stringify({ id: 'em_demo' }));
    write(path.join(pkg, 'data/ea_demo.json'), JSON.stringify({ id: 'ea_demo', edgeModelId: 'em_demo' }));

    const result = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    const zip = new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip'));
    const manifest = JSON.parse(zip.readAsText('package.json'));
    expect(validateManifest(manifest).errors).toEqual([]);
    expect(manifest.capabilities).toMatchObject({
      portals: [{ segment: 'demo', entry: 'portals/demo.json' }],
      navigations: [{ id: 'demo', entry: 'navigations/demo.json' }],
      designer_pages: [{ path: 'general/demo-list', entry: 'designer/general/demo-list.json' }],
      edge_models: [{ id: 'em_demo', entry: 'edge-models/em_demo.json' }],
      edge_apis: [{ id: 'ea_demo', edgeModelId: 'em_demo', entry: 'edge-apis/ea_demo.json' }],
    });
    expect(JSON.parse(zip.readAsText('designer/general/demo-list.json'))).toEqual({ document: { nodes: {} } });
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 60_000);
});

describe('appendo-platform pack dbObjects (#111)', () => {
  it('ships dbObjects as capabilities.db_objects and refuses a script the zip does not carry', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-db-'));
    const repo = {
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      requiredAppVersion: '>=0.0.1',
      serverModules: [{ id: 'main', source: 'server/main.ts' }],
      migrationsDir: 'db',
      dbObjects: [{
        objectType: 'table',
        objectName: 'demo_schema',
        installScript: 'db/install/demo.sqlserver.sql',
        uninstallScript: 'db/uninstall/demo.sqlserver.sql',
      }],
    };
    write(path.join(pkg, 'appendo.package.json'), JSON.stringify(repo));
    write(path.join(pkg, 'server/main.ts'), 'export function mount(): void {}');
    write(path.join(pkg, 'db/install/demo.sqlserver.sql'), 'SELECT 1;');
    write(path.join(pkg, 'db/uninstall/demo.sqlserver.sql'), 'SELECT 2;');

    const ok = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(ok.status, ok.stderr).toBe(0);
    const manifest = JSON.parse(new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip')).readAsText('package.json'));
    expect(validateManifest(manifest).errors).toEqual([]);
    expect(manifest.capabilities.db_objects).toEqual(repo.dbObjects);

    write(path.join(pkg, 'appendo.package.json'), JSON.stringify({
      ...repo,
      dbObjects: [{ ...repo.dbObjects[0], uninstallScript: 'db/uninstall/missing.sql' }],
    }));
    const bad = spawnSync(process.execPath, [bin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain('db/uninstall/missing.sql');
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 60_000);
});

describe('appendo-platform pack public UI modules', () => {
  // A package with uiPages needs the UI check the tarball carries (#116). The stage sits inside the repo, so it finds
  // esbuild and typescript as the installed platform does.
  const stage = fs.mkdtempSync(path.join(repoRoot, 'tools/platform-package/.stage-'));
  const stagedBin = path.join(stage, 'bin/appendo-platform.mjs');
  beforeAll(async () => {
    fs.cpSync(path.dirname(bin), path.dirname(stagedBin), { recursive: true });
    await stagePlatformAgentKit(repoRoot, stage, '1.0.0');
  }, 60_000);
  afterAll(() => fs.rmSync(stage, { recursive: true, force: true }));

  it('lists uiPages with surface public and publicUiModules in public_ui_modules, and refuses an unknown key', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-public-'));
    const repo = {
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      requiredAppVersion: '>=0.0.1',
      uiPages: [
        { pageKey: 'demo-catalog', title: 'Catalog', entry: 'ui/CatalogPage.tsx', route: 'catalog', surface: 'public' },
        { pageKey: 'demo-item', title: 'Item', entry: 'ui/ItemPage.tsx', route: 'items/:id' },
        { pageKey: 'demo-admin', title: 'Admin', entry: 'ui/AdminPage.tsx', route: 'admin' },
      ],
      publicUiModules: ['demo-item'],
    };
    write(path.join(pkg, 'appendo.package.json'), JSON.stringify(repo));
    for (const name of ['CatalogPage', 'ItemPage', 'AdminPage']) {
      write(path.join(pkg, `ui/${name}.tsx`), `export default function ${name}() { return null; }\n`);
    }

    const ok = spawnSync(process.execPath, [stagedBin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(ok.status, ok.stderr).toBe(0);
    const manifest = JSON.parse(new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip')).readAsText('package.json'));
    expect(validateManifest(manifest).errors).toEqual([]);
    expect(manifest.capabilities.public_ui_modules).toEqual(['demo-catalog', 'demo-item']);

    write(path.join(pkg, 'appendo.package.json'), JSON.stringify({ ...repo, publicUiModules: ['demo-missing'] }));
    const bad = spawnSync(process.execPath, [stagedBin, 'pack', '--package', pkg], { encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain('demo-missing');
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 120_000);

  it('ships the roles of a studio page, and refuses roles that install would refuse (#336)', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-roles-'));
    const pack = (page: Record<string, unknown>) => {
      write(path.join(pkg, 'appendo.package.json'), JSON.stringify({
        id: 'demo', name: 'Demo', version: '1.0.0', requiredAppVersion: '>=0.0.1',
        uiPages: [{ pageKey: 'demo-page', entry: 'ui/Page.tsx', route: 'page', ...page }],
      }));
      return spawnSync(process.execPath, [stagedBin, 'pack', '--package', pkg], { encoding: 'utf8' });
    };
    write(path.join(pkg, 'ui/Page.tsx'), 'export default function Page() { return null; }\n');

    const ok = pack({ allowRoles: ['DEMO_USER'] });
    expect(ok.status, ok.stderr).toBe(0);
    const manifest = JSON.parse(new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip')).readAsText('package.json'));
    expect(manifest.capabilities.ui_routes[0].allowRoles).toEqual(['DEMO_USER']);

    for (const page of [{ allowRoles: ['demo user'] }, { allowRoles: [] }, { allowRoles: ['DEMO_USER'], surface: 'public' }]) {
      const bad = pack(page);
      expect(bad.status).not.toBe(0);
      expect(bad.stderr).toContain('allowRoles');
    }
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 120_000);

  it('ships the operations catalog with its texts, checks them as install does, and refuses a field it does not ship', () => {
    const pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pack-catalog-'));
    const repo = {
      id: 'demo',
      name: 'Demo',
      version: '1.0.0',
      requiredAppVersion: '>=0.0.1',
      serverModules: [{ id: 'main', source: 'server/main.ts' }],
      cultureDir: 'culture',
      cultureKeys: ['us', 'ir', 'iq'].map((bundleId) => ({ source: `culture/${bundleId}.json`, bundleId })),
      apiCatalog: 'api-catalog/operations.json',
    };
    const pack = (manifest: Record<string, unknown>) => {
      write(path.join(pkg, 'appendo.package.json'), JSON.stringify(manifest));
      return spawnSync(process.execPath, [stagedBin, 'pack', '--package', pkg], { encoding: 'utf8' });
    };
    const sample = new AdmZip(buildPackageZipBuffer({ packageId: 'demo', name: 'Demo', version: '1.0.0', uiRoutes: [], apiCatalog: {} }));
    for (const entry of ['culture/us.json', 'culture/ir.json', 'culture/iq.json', 'api-catalog/operations.json']) {
      write(path.join(pkg, entry), sample.readAsText(entry));
    }
    write(path.join(pkg, 'server/main.ts'), 'export function mount(): void {}');

    const ok = pack(repo);
    expect(ok.status, ok.stderr).toBe(0);
    const zip = new AdmZip(path.join(pkg, 'dist/demo-1.0.0.zip'));
    const manifest = JSON.parse(zip.readAsText('package.json'));
    expect(validateManifest(manifest).errors).toEqual([]);
    expect(manifest.capabilities.api_catalog).toEqual([{ entry: 'api-catalog/operations.json' }]);
    expect(manifest.capabilities.culture_keys).toEqual(['us', 'ir', 'iq'].map((bundleId) => ({ entry: `culture/${bundleId}.json`, bundleId })));
    expect(JSON.parse(zip.readAsText('api-catalog/operations.json'))).toEqual(JSON.parse(sample.readAsText('api-catalog/operations.json')));
    expect(zip.getEntries().filter((entry) => entry.entryName.startsWith('culture/'))).toHaveLength(3);
    expect(manifest.integrity.artifactHash).toBe(computePackageArtifactHashFromZip(zip));

    write(path.join(pkg, 'other/ir.json'), '{"demo.title":"نمونه"}');
    const clash = pack({ ...repo, cultureKeys: [{ source: 'other/ir.json', bundleId: 'ir' }] });
    expect(clash.status).not.toBe(0);
    expect(clash.stderr).toContain('culture/ir.json');

    write(path.join(pkg, 'culture/ir.json'), '{}');
    const undescribed = pack(repo);
    expect(undescribed.status).not.toBe(0);
    expect(undescribed.stderr).toContain('demo.echo');

    const unknown = pack({ ...repo, navigationPatches: [] });
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toContain('"navigationPatches"');
    fs.rmSync(pkg, { recursive: true, force: true });
  }, 120_000);
});

describe('resolvePlatformRegistryDefaultsRoot (#111)', () => {
  it('uses cwd/src/config/platform-registry, else config/platform-registry beside dist', async () => {
    const { resolvePlatformRegistryDefaultsRoot } = await import('../../../src/server/utils/clientDistPath');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-root-'));
    const pkg = path.join(root, 'pkg');
    fs.mkdirSync(path.join(pkg, 'config', 'platform-registry'), { recursive: true });
    const cwd = path.join(root, 'cwd');
    fs.mkdirSync(cwd);
    const entry = path.join(pkg, 'dist', 'server.cjs');
    expect(resolvePlatformRegistryDefaultsRoot(cwd, entry)).toBe(path.join(pkg, 'dist', '..', 'config', 'platform-registry'));
    fs.mkdirSync(path.join(cwd, 'src', 'config', 'platform-registry'), { recursive: true });
    expect(resolvePlatformRegistryDefaultsRoot(cwd, entry)).toBe(path.join(cwd, 'src', 'config', 'platform-registry'));
    fs.rmSync(root, { recursive: true, force: true });
  });
});
