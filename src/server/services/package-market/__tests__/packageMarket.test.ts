import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCatalogKey, signCatalog } from '../../../../core/packages/packageCatalogSignature';
import { emptyPackageCatalog, type PackageCatalog } from '../../../../shared/packages/packageCatalog';

vi.mock('../../settings/appSettingsCache', () => ({ getCachedFlatSettings: () => ({}), mergeCachedFlatSettings: vi.fn() }));
vi.mock('../../../../core/ai/agent/runCultureContext', () => ({ resolveRunCultureContext: () => ({ language: 'en' }) }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotificationForRole: vi.fn() }));

import { checkPackageUpdates } from '../../package-updates/packageUpdates.service';
import { findCatalogSha256 } from '../catalogArtifact';
import {
  installFromMarket,
  prepareMarketInstall,
  readMarketImage,
  readPackageMarket,
  suggestMarketPackages,
  type PackageMarketDeps,
} from '../packageMarket.service';

const key = generateCatalogKey();
const at = '2026-12-23T10:00:00.000Z';
const text = (en: string) => ({ en, fa: en, ar: en });
const sha = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const ICON = 'icon bytes';
const BASE = 'https://mirror.test/catalog/';

type Needs = Array<{ packageId: string; versionRange: string }>;
const version = (id: string, value: string, extra: Record<string, unknown> = {}) => ({
  version: value, releasedAt: at, requiredAppVersion: '>=0.0.51', dependencies: [] as Needs,
  file: `packages/${id}/${value}.zip`, sizeBytes: 100, sha256: sha(`zip ${id} ${value}`), security: false, notes: text(`Notes ${value}`),
  contents: { pages: [], tables: [], apis: [], menus: [], workflows: [], serverModules: [], languages: [] }, ...extra,
});
const listing = (id: string, versions: ReturnType<typeof version>[], summary = 'Summary') => ({
  id, name: text(id), summary: text(summary), description: text('Description'), features: [text('Feature')], category: 'content' as const,
  publisher: { name: 'P', official: true }, license: { name: 'L' }, support: { url: 'https://example.test' },
  icon: { path: 'icon.png', sha256: sha(ICON) },
  screenshots: [{ path: 'a.html', sha256: 'b'.repeat(64), alt: text('a') }, { path: 'b.png', sha256: 'c'.repeat(64), alt: text('b') }],
  versions,
});

let root: string;
let files: Map<string, string>;
let installed: Array<{ packageId: string; version: string }>;
let calls: string[];
let stored: string[];
let failing: string | null;
let deps: PackageMarketDeps;

async function publish(packages: ReturnType<typeof listing>[]): Promise<void> {
  const catalog = { ...emptyPackageCatalog(), publishedAt: new Date().toISOString(), sequence: 5, packages } as PackageCatalog;
  const bytes = JSON.stringify(catalog);
  files.set('icon.png', ICON);
  for (const item of packages) for (const entry of item.versions) files.set(entry.file, `zip ${item.id} ${entry.version}`);
  const signature = JSON.stringify(signCatalog(Buffer.from(bytes), [key.privateKeyPem]));
  const report = await checkPackageUpdates({
    ...deps,
    fetchImpl: (async (url: string) => new Response(url.endsWith('.sig') ? signature : bytes)) as unknown as typeof fetch,
    runsFromPackage: () => true,
    notifyAdmins: async () => undefined,
  });
  expect(report.status).toBe('ok');
}

/** `notes` needs `base`, which is not installed. */
const twoPackages = () => publish([
  listing('notes', [version('notes', '1.0.0', { dependencies: [{ packageId: 'base', versionRange: '>=1.0.0 <2.0.0' }] })], 'Write articles'),
  listing('base', [version('base', '2.0.0'), version('base', '1.2.0'), version('base', '1.0.0')]),
]);
const NOTES_STEPS = [{ packageId: 'base', version: '1.2.0' }, { packageId: 'notes', version: '1.0.0' }];
const market = (id: string) => readPackageMarket(deps).packages.find((item) => item.id === id)!;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'package-market-'));
  vi.stubEnv('PACKAGE_STORAGE_ROOT', root);
  files = new Map();
  installed = [];
  calls = [];
  stored = [];
  failing = null;
  const act = (kind: string) => async (packageId: string, _actor: string, options: { version?: string; targetDataSource?: string } = {}) => {
    calls.push(`${kind} ${packageId} ${options.version}${options.targetDataSource ? ` in ${options.targetDataSource}` : ''}`);
    if (packageId === failing) return { success: false, error: 'refused', restoredVersion: null };
    installed = [...installed.filter((item) => item.packageId !== packageId), { packageId, version: options.version! }];
    return { success: true, packageId, version: options.version };
  };
  deps = {
    fetchImpl: (async (url: string) => {
      const body = files.get(url.slice(BASE.length));
      if (body === undefined) throw new Error('offline');
      return new Response(body);
    }) as unknown as typeof fetch,
    trustedKeys: [key],
    settings: () => ({ url: BASE, checkDaily: true }),
    platformVersion: () => '0.0.51',
    installed: () => installed,
    lifecycle: () => ({ install: act('install'), reinstall: act('update'), applyDeployment: act('deploy') }) as never,
    store: async (_zip, fileName) => { stored.push(fileName); },
    localChanges: (packageId) => [`${packageId} page`],
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('package market list', () => {
  it('plans dependencies first, in the newest version that fits', async () => {
    await twoPackages();
    expect(market('notes')).toMatchObject({ state: 'available', problem: null });
    expect(market('notes').steps.map(({ packageId, version: value }) => ({ packageId, version: value }))).toEqual(NOTES_STEPS);
  });

  it('does not take an installed dependency back, and names the one that is missing', async () => {
    await twoPackages();
    installed = [{ packageId: 'base', version: '2.0.0' }];
    expect(market('notes')).toMatchObject({ state: 'blocked', steps: [], problem: { kind: 'dependency', packageId: 'base' } });
  });

  it('offers the newest version this platform can run, and never a withdrawn one', async () => {
    const withdrawn = { reason: text('It loses data'), at };
    await publish([listing('notes', [
      version('notes', '1.3.0', { requiredAppVersion: '>=0.0.60' }),
      version('notes', '1.2.0', { withdrawn }),
      version('notes', '1.1.0', { security: true }),
      version('notes', '1.0.0'),
    ])]);
    expect(market('notes')).toMatchObject({ state: 'available', offer: { version: '1.1.0' } });
    installed = [{ packageId: 'notes', version: '1.0.0' }];
    expect(market('notes')).toMatchObject({ state: 'update', security: true, offer: { version: '1.1.0' } });
    expect(market('notes').changes.map((item) => item.version)).toEqual(['1.1.0']);
    installed = [{ packageId: 'notes', version: '1.2.0' }];
    expect(market('notes')).toMatchObject({
      state: 'installed', withdrawnReason: withdrawn.reason, problem: { kind: 'platform', requiredAppVersion: '>=0.0.60' },
    });
  });

  it('shows nothing and says so while no publisher key is trusted', async () => {
    await twoPackages();
    expect(readPackageMarket({ ...deps, trustedKeys: [] })).toMatchObject({ status: 'unsupported', packages: [] });
  });

  it('suggests the package that fits the need first, with the address of its page', async () => {
    await twoPackages();
    expect(suggestMarketPackages('I want to write articles', deps)[0]).toMatchObject({
      id: 'notes', href: '/studio/package-market/view/notes',
    });
    expect(calls).toEqual([]);
  });
});

describe('package market pictures', () => {
  it('serves a listed picture, and keeps it for when the catalog is out of reach', async () => {
    await twoPackages();
    expect(await readMarketImage(sha(ICON), deps)).toMatchObject({ contentType: 'image/png' });
    files.clear();
    expect((await readMarketImage(sha(ICON), deps)).bytes.toString()).toBe(ICON);
  });

  it('refuses a changed picture, one that is not listed and one that is not a picture', async () => {
    await twoPackages();
    files.set('icon.png', 'changed');
    await expect(readMarketImage(sha(ICON), deps)).rejects.toMatchObject({ statusCode: 502 });
    await expect(readMarketImage('d'.repeat(64), deps)).rejects.toMatchObject({ statusCode: 404 });
    await expect(readMarketImage('b'.repeat(64), deps)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('package market install', () => {
  it('downloads for the review without installing anything', async () => {
    await twoPackages();
    installed = [{ packageId: 'base', version: '0.9.0' }];
    const steps = await prepareMarketInstall('notes', 'admin', deps);
    expect(steps.map((step) => step.localChanges)).toEqual([['base page'], []]);
    expect(stored).toEqual(['base-1.2.0.zip', 'notes-1.0.0.zip']);
    expect(calls).toEqual([]);
  });

  it('installs what was reviewed, in order, and updates in the database the package is in', async () => {
    await twoPackages();
    installed = [{ packageId: 'base', version: '0.9.0' }];
    const result = await installFromMarket('notes', 'admin', { steps: NOTES_STEPS, targetDataSource: 'second' }, deps);
    expect(result).toMatchObject({ success: true });
    expect(calls).toEqual(['update base 1.2.0', 'install notes 1.0.0 in second']);
  });

  it('installs nothing when a file is not the signed one', async () => {
    await twoPackages();
    files.set('packages/notes/1.0.0.zip', 'changed');
    await expect(installFromMarket('notes', 'admin', { steps: NOTES_STEPS }, deps)).rejects.toMatchObject({ statusCode: 502 });
    expect(calls).toEqual([]);
    expect(readPackageMarket(deps).run).toBeNull();
  });

  it('installs nothing when the plan is not the reviewed one', async () => {
    await twoPackages();
    for (const steps of [undefined, [NOTES_STEPS[1]!], [{ packageId: 'base', version: '1.0.0' }, NOTES_STEPS[1]!]]) {
      await expect(installFromMarket('notes', 'admin', { steps }, deps)).rejects.toMatchObject({ statusCode: 409 });
    }
    expect(calls).toEqual([]);
  });

  it('stops at the first failure and says what stayed', async () => {
    await twoPackages();
    failing = 'notes';
    expect(await installFromMarket('notes', 'admin', { steps: NOTES_STEPS }, deps)).toMatchObject({
      success: false, failedPackageId: 'notes', completed: ['base'],
    });
    failing = 'base';
    installed = [];
    calls = [];
    expect(await installFromMarket('notes', 'admin', { steps: NOTES_STEPS }, deps)).toMatchObject({ failedPackageId: 'base', completed: [] });
    expect(calls).toEqual(['install base 1.2.0']);
  });

  it('refuses a second install while one runs, and shows where the first one is', async () => {
    await twoPackages();
    let release = (): void => undefined;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    const first = installFromMarket('notes', 'admin', { steps: NOTES_STEPS }, { ...deps, store: () => waiting });
    await vi.waitFor(() => expect(readPackageMarket(deps).run).toMatchObject({ packageId: 'notes', position: 1, total: 2 }));
    await expect(prepareMarketInstall('base', 'admin', deps)).rejects.toMatchObject({ statusCode: 409 });
    release();
    expect(await first).toMatchObject({ success: true });
  });

  it('does not use a local file of the same version that is not the signed one', async () => {
    await twoPackages();
    fs.mkdirSync(path.join(root, 'metadata'), { recursive: true });
    const { writePackageIndex } = await import('../../../../core/packages/PackageFileStore');
    writePackageIndex({ packages: [{ packageId: 'base', versions: [{ version: '1.2.0' }] }] } as never);
    await expect(prepareMarketInstall('notes', 'admin', deps)).rejects.toMatchObject({ statusCode: 409 });
    expect(stored).toEqual([]);
  });

  it('recognizes a signed ZIP that an admin uploads by hand', async () => {
    await twoPackages();
    expect(findCatalogSha256(Buffer.from('zip base 1.2.0'), [key])).toBe(sha('zip base 1.2.0'));
    expect(findCatalogSha256(Buffer.from('zip base 1.2.0 changed'), [key])).toBeNull();
  });
});
