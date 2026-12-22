import { describe, expect, it } from 'vitest';
import { validateManifest } from '../../../../core/packages/PackageManifestValidator';
import { buildScaffoldPackageZip } from '../../../../core/packages/testkit/packageZipBuilder';
import { collectHostSpecifiers, PACKAGE_SERVER_HOST_MODULES } from '../packageServerModuleHost';
import { evaluateServerModuleBundle, preloadHostModules } from '../packageServerModuleRuntime.service';
import AdmZip from 'adm-zip';

const scaffoldManifest = (): Record<string, any> => {
  const zip = new AdmZip(buildScaffoldPackageZip('server-module-test'));
  return JSON.parse(zip.getEntry('package.json')!.getData().toString('utf8'));
};

describe('capabilities.server_modules', () => {
  it('accepts a module with an id and a .cjs entry', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.server_modules = [{ id: 'main', entry: 'server/main.cjs' }];
    expect(validateManifest(manifest).errors.filter((e) => e.includes('server_modules'))).toEqual([]);
  });

  it('rejects unsafe entries, bad ids, duplicates and unknown fields', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.server_modules = [
      { id: 'main', entry: '../escape.cjs' },
      { id: 'main', entry: 'server/a.cjs' },
      { id: 'Bad Id', entry: 'server/b.ts' },
      { id: 'other', entry: 'server/c.cjs', extra: true },
    ];
    const errors = validateManifest(manifest).errors.filter((e) => e.includes('server_modules'));
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('server_modules[0].entry'),
      expect.stringContaining('server_modules[1].id "main" is duplicated'),
      expect.stringContaining('server_modules[2].id'),
      expect.stringContaining('server_modules[2].entry'),
      expect.stringContaining('server_modules[3]: unknown field "extra"'),
    ]));
  });
});

describe('capabilities.session_context (#30)', () => {
  it('accepts user and application keys next to a server module, and keeps them', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.server_modules = [{ id: 'context', entry: 'server/context.cjs' }];
    manifest.capabilities.session_context = [
      { key: 'tier', scope: 'user', visibility: 'BOTH', label: 'Tier', description: 'Customer tier.' },
      { key: 'edition', scope: 'application', visibility: 'SERVER', label: 'Edition' },
    ];
    const result = validateManifest(manifest);
    expect(result.errors).toEqual([]);
    const capabilities = (result.manifest as { capabilities: Record<string, unknown> }).capabilities;
    expect(capabilities.session_context).toEqual(manifest.capabilities.session_context);
  });

  it('rejects keys without a server module, bad fields and duplicates', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.session_context = [
      { key: 'tier', scope: 'user', visibility: 'BOTH', label: 'Tier' },
      { key: 'tier', scope: 'user', visibility: 'SERVER', label: 'Again' },
      { key: 'Bad.Key', scope: 'tenant', visibility: 'NONE', label: '', extra: 1 },
    ];
    const errors = validateManifest(manifest).errors.filter((e) => e.includes('session_context'));
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('needs a server module'),
      expect.stringContaining('session_context[1].key "tier" is duplicated'),
      expect.stringContaining('session_context[2]: unknown field "extra"'),
      expect.stringContaining('session_context[2].scope'),
      expect.stringContaining('session_context[2].key'),
      expect.stringContaining('session_context[2].visibility'),
      expect.stringContaining('session_context[2].label'),
    ]));
  });
});

describe('validated manifest', () => {
  it('keeps personal shortcuts and a public ui route surface', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.ui_routes = [
      { pageKey: 'my-workbooks', entry: 'ui/my-workbooks.js', suggestedRoutePattern: 'my-workbooks', surface: 'personal' },
      { pageKey: 'shared-workbook', entry: 'ui/shared-workbook.js', suggestedRoutePattern: 'shared/workbooks/:workbookId', surface: 'public' },
    ];
    manifest.capabilities.public_ui_modules = ['shared-workbook'];
    manifest.capabilities.personal_shortcuts = [{
      id: 'my-workbooks',
      pageKey: 'my-workbooks',
      labelKey: 'nav.my-workbooks',
      descriptionKey: 'nav.my-workbooks.description',
      icon: 'table-2',
      order: 10,
    }];
    const result = validateManifest(manifest);
    expect(result.errors).toEqual([]);
    const capabilities = (result.manifest as { capabilities: Record<string, unknown> }).capabilities;
    expect(capabilities.personal_shortcuts).toEqual(manifest.capabilities.personal_shortcuts);
    expect((capabilities.ui_routes as Array<{ surface?: string }>)[1]?.surface).toBe('public');
  });

  it('keeps server_modules, api_catalog and per-bundle culture_keys', () => {
    const manifest = scaffoldManifest();
    manifest.capabilities.server_modules = [{ id: 'main', entry: 'server/main.cjs' }];
    manifest.capabilities.api_catalog = [{ entry: 'api-catalog/operations.json' }];
    manifest.capabilities.culture_keys = [{ entry: 'culture/us.json' }, { entry: 'culture/ir.json', bundleId: 'ir' }];
    const result = validateManifest(manifest);
    expect(result.errors).toEqual([]);
    const capabilities = (result.manifest as { capabilities: Record<string, unknown> }).capabilities;
    expect(capabilities.server_modules).toEqual([{ id: 'main', entry: 'server/main.cjs' }]);
    expect(capabilities.api_catalog).toEqual([{ entry: 'api-catalog/operations.json' }]);
    expect(capabilities.culture_keys).toEqual([{ entry: 'culture/us.json' }, { entry: 'culture/ir.json', bundleId: 'ir' }]);
  });
});

describe('package server module host', () => {
  it('collects every appendo-host require once', () => {
    const code = [
      'const a = require("appendo-host:src/server/errors/HttpError.ts");',
      "const b = require('appendo-host:src/core/logging/Logger.ts');",
      'const c = require("appendo-host:src/server/errors/HttpError.ts");',
      'const d = require("express");',
    ].join('\n');
    expect(collectHostSpecifiers(code)).toEqual([
      'src/server/errors/HttpError.ts',
      'src/core/logging/Logger.ts',
    ]);
  });

  it('lists only platform files that exist', async () => {
    const fs = await import('node:fs');
    for (const specifier of Object.keys(PACKAGE_SERVER_HOST_MODULES)) {
      expect(fs.existsSync(specifier), specifier).toBe(true);
    }
  });

  it('refuses a platform module that is not allowlisted', async () => {
    await expect(preloadHostModules('require("appendo-host:src/server/bootstrap.ts")'))
      .rejects.toThrow('is not available to package server modules');
  });
});

describe('evaluateServerModuleBundle', () => {
  it('gives the bundle preloaded host modules and npm packages, and returns its exports', async () => {
    const code = [
      'const { HttpError } = require("appendo-host:src/server/errors/HttpError.ts");',
      'const path = require("node:path");',
      'exports.mount = (router, context) => { router.mounted = [context.packageId, path.basename("/a/b"), typeof HttpError]; };',
    ].join('\n');
    const exports = evaluateServerModuleBundle(code, await preloadHostModules(code), 'test.cjs');
    const router: Record<string, unknown> = {};
    await exports.mount?.(router as never, { packageId: 'pkg', version: '1.0.0', settingsPath: 'settings.json', packageDir: '' });
    expect(router.mounted).toEqual(['pkg', 'b', 'function']);
  });

  it('fails when a host module was not preloaded', () => {
    expect(() => evaluateServerModuleBundle('require("appendo-host:src/core/logging/Logger.ts")', new Map(), 'test.cjs'))
      .toThrow('was not preloaded');
  });
});

describe('appendo-ui-host requires in server bundles (#111)', () => {
  it('resolves a listed platform module through its src path', async () => {
    const code = 'module.exports.read = () => require("appendo-ui-host:@/shared/profile/profileDisplayName");';
    const hostModules = await preloadHostModules(code);
    const mod = hostModules.get('appendo-ui-host:@/shared/profile/profileDisplayName');
    expect(mod).toBe(await import('../../../../shared/profile/profileDisplayName'));
  });

  it('loads a UI-only module and fails only when the server reads from it', async () => {
    const code = 'const ui = require("appendo-ui-host:@/shared/ui/GridStackedLinesCell"); module.exports.mount = () => ui.GridStackedLinesCell;';
    const exports = evaluateServerModuleBundle(code, await preloadHostModules(code), 'ui-only.cjs');
    expect(() => (exports.mount as () => unknown)()).toThrow(/not available to package server modules/);
  });
});

describe('requireFromPlatform', () => {
  it('tries each install location and returns the first that has the module', async () => {
    const { requireFromPlatform } = await import('../packageServerModuleRuntime.service');
    const missing = Object.assign(() => { throw Object.assign(new Error('nope'), { code: 'MODULE_NOT_FOUND' }); }, {}) as unknown as NodeJS.Require;
    const found = Object.assign(() => ({ ok: true }), {}) as unknown as NodeJS.Require;
    expect(requireFromPlatform('x', [missing, found])).toEqual({ ok: true });
    expect(() => requireFromPlatform('x', [missing])).toThrow('nope');
  });
});

describe('extractPackageFiles', () => {
  it('extracts once per artifact and again when the artifact changes', async () => {
    const fsMod = await import('node:fs');
    const osMod = await import('node:os');
    const pathMod = await import('node:path');
    const AdmZipMod = (await import('adm-zip')).default;
    const { extractPackageFiles } = await import('../packageServerModuleRuntime.service');
    const root = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'pkg-extract-'));
    const zipA = new AdmZipMod();
    zipA.addFile('db/install/a.sql', Buffer.from('select 1'));
    const dir = extractPackageFiles(zipA, 'demo', '1.0.0', 'sig-a', root);
    expect(fsMod.readFileSync(pathMod.join(dir, 'db/install/a.sql'), 'utf8')).toBe('select 1');

    const zipB = new AdmZipMod();
    zipB.addFile('db/install/b.sql', Buffer.from('select 2'));
    expect(extractPackageFiles(zipB, 'demo', '1.0.0', 'sig-a', root)).toBe(dir);
    expect(fsMod.existsSync(pathMod.join(dir, 'db/install/b.sql'))).toBe(false);

    extractPackageFiles(zipB, 'demo', '1.0.0', 'sig-b', root);
    expect(fsMod.existsSync(pathMod.join(dir, 'db/install/a.sql'))).toBe(false);
    expect(fsMod.readFileSync(pathMod.join(dir, 'db/install/b.sql'), 'utf8')).toBe('select 2');
    fsMod.rmSync(root, { recursive: true, force: true });
  });
});
