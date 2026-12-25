import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCatalogKey, signCatalog } from '../../../../core/packages/packageCatalogSignature';
import { emptyPackageCatalog, type PackageCatalog } from '../../../../shared/packages/packageCatalog';
import {
  DEFAULT_PACKAGE_CATALOG_SETTINGS,
  parsePackageCatalogSettings,
} from '../../../../shared/api/contracts/package-updates/types';

vi.mock('../../settings/appSettingsCache', () => ({ getCachedFlatSettings: () => ({}), mergeCachedFlatSettings: vi.fn() }));
vi.mock('../../../../core/ai/agent/runCultureContext', () => ({ resolveRunCultureContext: () => ({ language: 'en' }) }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotificationForRole: vi.fn() }));

import {
  announcePackageUpdates,
  checkPackageUpdates,
  readPackageUpdates,
  runDailyPackageUpdateCheck,
  type PackageUpdatesDeps,
} from '../packageUpdates.service';

// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [], upsertUserAttributeValue: vi.fn() }));

const key = generateCatalogKey();
const text = (en: string) => ({ en, fa: en, ar: en });
const image = { path: 'a.png', sha256: 'a'.repeat(64) };
const at = '2026-12-23T10:00:00.000Z';

const version = (value: string, extra: Record<string, unknown> = {}) => ({
  version: value, releasedAt: at, requiredAppVersion: '>=0.0.51', dependencies: [], file: `packages/notes/${value}.zip`, sizeBytes: 1,
  sha256: 'b'.repeat(64), security: false, notes: text(`Notes ${value}`),
  contents: { pages: [], tables: [], apis: [], menus: [], workflows: [], serverModules: [], languages: [] }, ...extra,
});

function catalogWith(versions: ReturnType<typeof version>[], extra: Partial<PackageCatalog> = {}): PackageCatalog {
  return {
    ...emptyPackageCatalog(),
    publishedAt: new Date().toISOString(),
    sequence: 5,
    platform: { version: '0.0.52', releasedAt: at, url: 'https://example.test/r', security: false },
    packages: [{
      id: 'notes', name: text('Notes'), summary: text('s'), description: text('d'), features: [text('f')], category: 'content',
      publisher: { name: 'P', official: true }, license: { name: 'L' }, support: { url: 'https://example.test' },
      icon: image, screenshots: [{ ...image, alt: text('a') }, { ...image, alt: text('b') }], versions,
    }],
    ...extra,
  };
}

let root: string;
let served: { catalog: string; signature: string } | null;
let requests: Array<{ url: string; init?: RequestInit }>;
let notices: Array<{ title: string; severity: string }>;
let deps: PackageUpdatesDeps;

const serve = (catalog: PackageCatalog, signer = key): void => {
  const bytes = JSON.stringify(catalog);
  served = { catalog: bytes, signature: JSON.stringify(signCatalog(Buffer.from(bytes), [signer.privateKeyPem])) };
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'package-updates-'));
  vi.stubEnv('PACKAGE_STORAGE_ROOT', root);
  served = null;
  requests = [];
  notices = [];
  deps = {
    fetchImpl: (async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      if (!served) throw new Error('offline');
      return new Response(url.endsWith('.sig') ? served.signature : served.catalog);
    }) as unknown as typeof fetch,
    trustedKeys: [key],
    settings: () => ({ url: 'https://mirror.test/catalog/', checkDaily: true }),
    platformVersion: () => '0.0.51',
    runsFromPackage: () => true,
    installed: () => [{ packageId: 'notes', version: '1.0.0' }, { packageId: 'private-one', version: '1.0.0' }],
    notifyAdmins: async ({ textFor, severity }) => { notices.push({ ...await textFor(1), severity }); },
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('package updates', () => {
  it('reports the platform and package updates with every change since the installed version', async () => {
    serve(catalogWith([version('1.2.0'), version('1.1.0', { security: true }), version('1.0.0')]));
    const report = await checkPackageUpdates(deps);
    expect(report.status).toBe('ok');
    expect(report.platform).toMatchObject({ currentVersion: '0.0.51', version: '0.0.52' });
    expect(report.platform?.commands).toHaveLength(2);
    expect(report.packages).toHaveLength(1);
    expect(report.packages[0]).toMatchObject({ version: '1.2.0', security: true, downloadUrl: 'https://mirror.test/catalog/packages/notes/1.2.0.zip' });
    expect(report.packages[0].changes.map((item) => item.version)).toEqual(['1.2.0', '1.1.0']);
    expect(readPackageUpdates({ ...deps, runsFromPackage: () => false }).platform?.commands).toBeNull();
  });

  it('offers the newest version this platform can run and names the one it cannot', async () => {
    serve(catalogWith([version('2.0.0', { requiredAppVersion: '>=0.0.60' }), version('1.1.0')]));
    expect((await checkPackageUpdates(deps)).packages[0]).toMatchObject({
      version: '1.1.0', needsPlatform: { version: '2.0.0', requiredAppVersion: '>=0.0.60' },
    });
    serve(catalogWith([version('2.0.0', { requiredAppVersion: '>=0.0.60' })]));
    expect((await checkPackageUpdates(deps)).packages[0]).toMatchObject({ version: null, downloadUrl: null });
  });

  it('never offers a withdrawn version and warns about an installed one', async () => {
    const withdrawn = { at, reason: text('Loses data') };
    serve(catalogWith([version('1.1.0', { withdrawn }), version('1.0.0', { withdrawn })]));
    expect((await checkPackageUpdates(deps)).packages[0]).toMatchObject({ version: null, withdrawnReason: { en: 'Loses data' }, changes: [] });
  });

  it('keeps the last good catalog when offline, tampered with, signed by a stranger or older', async () => {
    serve(catalogWith([version('1.1.0')]));
    await checkPackageUpdates(deps);
    served = null;
    expect(await checkPackageUpdates(deps)).toMatchObject({ status: 'unreachable', packages: [{ version: '1.1.0' }] });
    serve(catalogWith([version('9.0.0')]), generateCatalogKey());
    expect(await checkPackageUpdates(deps)).toMatchObject({ status: 'refused', packages: [{ version: '1.1.0' }] });
    serve(catalogWith([version('1.0.5')], { sequence: 4 }));
    expect(await checkPackageUpdates(deps)).toMatchObject({ status: 'refused', packages: [{ version: '1.1.0' }] });
    const cache = path.join(root, 'catalog/cache.json');
    fs.writeFileSync(cache, fs.readFileSync(cache, 'utf8').replace('1.1.0', '1.9.0'));
    expect(readPackageUpdates(deps).packages).toEqual([]);
  });

  it('says that a valid but old catalog is old', async () => {
    serve(catalogWith([version('1.1.0')], { publishedAt: new Date(Date.now() - 91 * 86_400_000).toISOString() }));
    expect((await checkPackageUpdates(deps)).status).toBe('stale');
    serve(catalogWith([version('1.1.0')], { publishedAt: new Date().toISOString() }));
    expect((await checkPackageUpdates(deps)).status).toBe('ok');
    const later = Date.now() + 15 * 86_400_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect(readPackageUpdates(deps).status).toBe('stale');
    vi.restoreAllMocks();
  });

  it('asks for the two catalog files only and says nothing about this server', async () => {
    serve(catalogWith([version('1.1.0')]));
    await checkPackageUpdates(deps);
    expect(requests.map((item) => item.url).sort()).toEqual([
      'https://mirror.test/catalog/catalog.json', 'https://mirror.test/catalog/catalog.json.sig',
    ]);
    expect(JSON.stringify(requests)).not.toContain('private-one');
  });

  it('asks nothing while the platform has no catalog key, or the daily check is off', async () => {
    serve(catalogWith([version('1.1.0')]));
    expect((await checkPackageUpdates({ ...deps, trustedKeys: [] })).status).toBe('unsupported');
    await runDailyPackageUpdateCheck({ ...deps, settings: () => ({ url: 'https://mirror.test/', checkDaily: false }) });
    expect(requests).toEqual([]);
  });

  it('tells the admins once per version', async () => {
    serve(catalogWith([version('1.1.0', { security: true })]));
    await runDailyPackageUpdateCheck(deps);
    await runDailyPackageUpdateCheck(deps);
    expect(notices).toMatchObject([
      { title: 'Update available: AppEndO 0.0.52', severity: 'info' },
      { title: 'Security update: Notes 1.1.0', severity: 'warning' },
    ]);
    serve(catalogWith([version('1.2.0'), version('1.1.0')], { sequence: 6 }));
    expect(await announcePackageUpdates(await checkPackageUpdates(deps), deps)).toBe(1);
  });

  it('accepts only a plain web address and falls back to the default', () => {
    expect(parsePackageCatalogSettings({ url: 'http://mirror.local/catalog', checkDaily: false })).toEqual({ url: 'http://mirror.local/catalog/', checkDaily: false });
    for (const url of ['file:///etc', 'https://user:pw@x.test/', 'https://x.test/?a=1', 'nope']) {
      expect(parsePackageCatalogSettings({ url, checkDaily: true })).toEqual(DEFAULT_PACKAGE_CATALOG_SETTINGS);
    }
  });
});
