import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computePackageArtifactHashFromZip } from '../../../src/core/packages/packageArtifactHash';
import { generateCatalogKey, openSignedCatalog, signCatalog } from '../../../src/core/packages/packageCatalogSignature';
import { readCatalogFolder } from '../src/catalogRepo';
import { catalogCommand } from '../src/commands/catalog';
import { packCommand, publishPackageCommand, type InstallCheck, type PublishPackageDeps } from '../src/commands/publishPackage';
import { publishPlatformCommand } from '../src/commands/publishPlatform';
import { describePackageContents, findPackageContentProblems } from '../src/packagePublish';
import { tokenLegacyPrivateProductStem } from '../../../scripts/hygiene/verticalFootprintTokens.mjs';

const text = (en: string) => ({ en, fa: `${en} fa`, ar: `${en} ar` });
const key = generateCatalogKey();
let work: string;
let root: string;
let packageDir: string;
let remote: string;
let checks: InstallCheck[];
let lines: string[];

const run = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });

function png(width: number, height: number, marker: number): Buffer {
  const bytes = Buffer.alloc(32, marker);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(bytes);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

type Listing = Record<string, unknown> & { changes: Record<string, unknown> };
function writeVersion(version: string, options: { requires?: string; dependencies?: unknown[]; listing?: (value: Listing) => void } = {}): void {
  fs.writeFileSync(path.join(packageDir, 'appendo.package.json'), JSON.stringify({
    id: 'sample-notes', name: 'Sample notes', version, requiredAppVersion: options.requires ?? '>=0.0.51', dependencies: options.dependencies ?? [],
  }));
  const listing: Listing = {
    name: text('Notes'), summary: text('Short notes'), description: text('Notes for a team'), features: [text('Search')],
    category: 'content', publisher: { name: 'AppEndO', official: true }, license: { name: 'Free' }, support: { url: 'https://example.test/support' },
    icon: 'icon.svg', screenshots: [{ file: 'one.png', alt: text('List') }, { file: 'two.png', alt: text('Editor') }],
    changes: { [version]: { notes: text(`Version ${version}`) } },
  };
  options.listing?.(listing);
  fs.writeFileSync(path.join(packageDir, 'market/listing.json'), JSON.stringify(listing));
  run(packageDir, 'add', '-A');
  run(packageDir, 'commit', '-q', '-m', version);
}

function pack(_root: string, dir: string): void {
  const source = JSON.parse(fs.readFileSync(path.join(dir, 'appendo.package.json'), 'utf8')) as Record<string, unknown> & { id: string; version: string };
  const zip = new AdmZip();
  zip.addFile('db/install/notes.sql', Buffer.from('SELECT 1;'));
  zip.addFile('package.json', Buffer.from(JSON.stringify({
    ...source,
    $schemaVersion: '1.0',
    capabilities: {
      apis: [], ui_components: [], mcp_servers: [], edge_models: [], edge_apis: [], edge_model_studio_meta: [], install_hooks: [],
      db_objects: [{ objectType: 'table', objectName: 'sample_notes', installScript: 'db/install/notes.sql' }],
    },
    overridePolicy: { apis: 'allow', ui_components: 'allow', db_objects: 'allow' },
    integrity: { algorithm: 'sha256', artifactHash: computePackageArtifactHashFromZip(zip) },
  })));
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
  zip.writeZip(path.join(dir, 'dist', `${source.id}-${source.version}.zip`));
}

const deps = (extra: Partial<PublishPackageDeps> = {}): PublishPackageDeps & { tags: string[] } => ({
  env: { ...process.env, APPENDO_CATALOG_KEY: path.join(work, 'catalog.pem') },
  log: (line) => lines.push(line),
  now: () => new Date('2026-12-23T10:00:00.000Z'),
  trustedKeys: [key],
  remote,
  repoRoot: root,
  pack,
  installCheck: async (_root, check) => { checks.push(check); return 'OK'; },
  tags: ['v0.0.51', 'v0.0.52'],
  ...extra,
});
const author = 'Tester <t@example.test>';
const publish = (extra: Partial<PublishPackageDeps> = {}) => publishPackageCommand({ positional: [packageDir], flags: { push: true, author } }, deps(extra));
const catalog = (positional: string[], flags: Record<string, string | boolean> = {}) =>
  catalogCommand({ positional, flags: { push: true, author, ...flags } }, deps());

function published(): string {
  const dir = fs.mkdtempSync(path.join(work, 'published-'));
  run(work, 'clone', '-q', remote, dir);
  return dir;
}

beforeEach(async () => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-catalog-test-'));
  root = path.join(work, 'platform');
  packageDir = path.join(work, 'package');
  remote = path.join(work, 'remote.git');
  checks = [];
  lines = [];
  fs.writeFileSync(path.join(work, 'catalog.pem'), key.privateKeyPem);
  fs.mkdirSync(path.join(root, 'tools/appendo-cli'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tools/appendo-cli/package-repos.json'), '{"packages":[{"id":"sample-notes","public":true}]}');
  fs.mkdirSync(path.join(packageDir, 'market'), { recursive: true });
  run(work, 'init', '-q', '--bare', '-b', 'main', remote);
  run(packageDir, 'init', '-q');
  fs.writeFileSync(path.join(packageDir, '.gitignore'), 'dist\n');
  fs.writeFileSync(path.join(packageDir, 'market/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');
  fs.writeFileSync(path.join(packageDir, 'market/one.png'), png(1280, 800, 1));
  fs.writeFileSync(path.join(packageDir, 'market/two.png'), png(1280, 800, 2));
  writeVersion('1.0.0');
  await catalog(['platform', '0.0.51']);
});
afterEach(() => fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 }));

describe('catalog signature', () => {
  it('refuses a changed catalog, an unknown key and a missing signature', () => {
    const dir = published();
    const bytes = fs.readFileSync(path.join(dir, 'catalog.json'));
    const signature = fs.readFileSync(path.join(dir, 'catalog.json.sig'), 'utf8');
    expect(openSignedCatalog(bytes, signature, [key]).ok).toBe(true);
    const changed = Buffer.from(bytes.toString('utf8').replace('0.0.51', '0.0.99'));
    expect(openSignedCatalog(changed, signature, [key])).toMatchObject({ ok: false, code: 'untrusted' });
    expect(openSignedCatalog(bytes, signature, [generateCatalogKey()])).toMatchObject({ ok: false, code: 'untrusted' });
    expect(openSignedCatalog(bytes, signature, [])).toMatchObject({ ok: false, code: 'untrusted' });
    expect(openSignedCatalog(bytes, '', [key])).toMatchObject({ ok: false, code: 'untrusted' });
    // A stranger's signature under a trusted key id.
    const forged = signCatalog(bytes, [generateCatalogKey().privateKeyPem]);
    forged.signatures[0].keyId = key.keyId;
    expect(openSignedCatalog(bytes, JSON.stringify(forged), [key])).toMatchObject({ ok: false, code: 'untrusted' });
  });

  it('accepts either key while the key is being changed', () => {
    const next = generateCatalogKey();
    const bytes = fs.readFileSync(path.join(published(), 'catalog.json'));
    const both = JSON.stringify(signCatalog(bytes, [key.privateKeyPem, next.privateKeyPem]));
    expect(openSignedCatalog(bytes, both, [key]).ok).toBe(true);
    expect(openSignedCatalog(bytes, both, [next]).ok).toBe(true);
  });
});

describe('publish-package', () => {
  it('packs a package that has a portal with the packer that ships portals', () => {
    const manifest = { id: 'sample-notes', name: 'Sample notes', version: '1.0.1', requiredAppVersion: '>=0.0.51' };
    const write = (value: object): void => fs.writeFileSync(path.join(packageDir, 'appendo.package.json'), JSON.stringify(value));
    write(manifest);
    expect(packCommand(root, packageDir, process.env).cwd).toBe(root);
    write({ ...manifest, portals: [{ segment: 'notes', file: 'portals/notes.json' }] });
    expect(() => packCommand(root, packageDir, process.env)).toThrow('"portals" needs the packer of @appendo/platform');
    const packer = path.join(packageDir, 'node_modules/@appendo/platform/bin/appendo-platform.mjs');
    fs.mkdirSync(path.dirname(packer), { recursive: true });
    fs.writeFileSync(packer, '');
    expect(packCommand(root, packageDir, process.env)).toEqual({ command: process.execPath, args: [packer, 'pack', '--package', '.'], cwd: packageDir });
  });

  it('lists the languages of a culture folder', () => {
    const zip = new AdmZip();
    for (const name of ['us', 'ir', 'iq']) zip.addFile(`culture/${name}.json`, Buffer.from('{}'));
    const manifest = { capabilities: { apis: [], db_objects: [] } } as unknown as Parameters<typeof describePackageContents>[1];
    expect(describePackageContents(zip, manifest).languages).toEqual(['ar', 'en', 'fa']);
  });

  it('publishes a version, then an update that is tested from the previous one', async () => {
    await publish();
    writeVersion('1.1.0', { listing: (value) => { value.changes = { '1.1.0': { notes: text('Fix'), security: true } }; } });
    await publish();
    const dir = published();
    const result = readCatalogFolder(dir, [key]);
    expect(result?.sequence).toBe(3);
    expect(result?.packages[0]).toMatchObject({
      id: 'sample-notes',
      versions: [{ version: '1.1.0', security: true, contents: { tables: ['sample_notes'] } }, { version: '1.0.0', security: false }],
    });
    expect(checks.map((item) => Boolean(item.previous))).toEqual([false, false, true]);
    await expect(catalogCommand({ positional: ['verify', dir], flags: {} }, deps())).resolves.toBe(0);
    fs.appendFileSync(path.join(dir, 'packages/sample-notes/1.1.0/sample-notes-1.1.0.zip'), 'x');
    await expect(catalogCommand({ positional: ['verify', dir], flags: {} }, deps())).rejects.toThrow('is not the file in the catalog');
  }, 60_000);

  it('publishes nothing without --push or when the install test fails', async () => {
    await publishPackageCommand({ positional: [packageDir], flags: { author } }, deps());
    expect(lines.at(-1)).toContain('Nothing was published');
    await expect(publish({ installCheck: async () => { throw new Error('install failed'); } })).rejects.toThrow('install failed');
    expect(readCatalogFolder(published(), [key])?.packages).toEqual([]);
  }, 60_000);

  it('refuses a package the owner did not name', async () => {
    fs.writeFileSync(path.join(root, 'tools/appendo-cli/package-repos.json'), '{"packages":[{"id":"sample-notes"}]}');
    await expect(publish()).rejects.toThrow('not a public package');
  });

  it('refuses a platform nobody has, a missing dependency and an old version', async () => {
    writeVersion('1.0.1', { requires: '>=0.0.90' });
    await expect(publish()).rejects.toThrow('latest public one is 0.0.51');
    writeVersion('1.0.2', { dependencies: [{ packageId: 'other-part', versionRange: '>=1.0.0' }] });
    await expect(publish()).rejects.toThrow('other-part >=1.0.0, which is not public');
    writeVersion('1.0.3');
    await publish();
    await expect(publish()).rejects.toThrow('already public');
  }, 60_000);

  it('refuses an incomplete listing, an active icon, uneven screenshots and uncommitted work', async () => {
    writeVersion('1.0.1', { listing: (value) => { value.summary = { en: 'Only English' }; } });
    await expect(publish()).rejects.toThrow('summary.fa');
    writeVersion('1.0.1', { listing: (value) => { value.changes = {}; } });
    await expect(publish()).rejects.toThrow('has no "changes" for version 1.0.1');
    writeVersion('1.0.1');
    fs.writeFileSync(path.join(packageDir, 'market/two.png'), png(800, 600, 2));
    await expect(publish()).rejects.toThrow('uncommitted');
    writeVersion('1.0.2');
    await expect(publish()).rejects.toThrow('same size');
    fs.writeFileSync(path.join(packageDir, 'market/icon.svg'), '<svg onload="x()"/>');
    writeVersion('1.0.3');
    await expect(publish()).rejects.toThrow('plain SVG');
  }, 60_000);

  it('refuses to push with a key the platform does not trust', async () => {
    await expect(publish({ trustedKeys: [] })).rejects.toThrow('does not trust this signing key');
  });

  it('finds private product names and secrets without printing them', () => {
    const name = tokenLegacyPrivateProductStem();
    const token = `ghp_${'a1'.repeat(18)}`;
    const problems = findPackageContentProblems([
      { name: 'a.js', text: `const x = "${name}";` },
      { name: 'b.js', text: `const t = "${token}";` },
      { name: 'c.js', text: `-----BEGIN ${'PRIVATE'} KEY-----\n${'QUJD'.repeat(16)}` },
      { name: 'd.js', text: `starts with -----BEGIN ${'PRIVATE'} KEY-----; password = form.password` },
    ]);
    expect(problems).toHaveLength(3);
    expect(problems.join()).not.toContain(token);
    expect(problems.join()).not.toContain(name);
  });
});

describe('catalog command', () => {
  it('withdraws a version with a reason and keeps it listed', async () => {
    await publish();
    const reason = path.join(work, 'reason.json');
    fs.writeFileSync(reason, JSON.stringify(text('Loses data')));
    await catalog(['withdraw', 'sample-notes', '1.0.0'], { reason });
    expect(readCatalogFolder(published(), [key])?.packages[0].versions[0].withdrawn?.reason.en).toBe('Loses data');
  }, 60_000);

  it('names only a released platform version and never goes back', async () => {
    await expect(catalog(['platform', '0.0.77'])).rejects.toThrow('is not released');
    await catalog(['platform', '0.0.52'], { security: true });
    await expect(catalog(['platform', '0.0.51'])).rejects.toThrow('is older');
    expect(readCatalogFolder(published(), [key])?.platform).toMatchObject({ version: '0.0.52', security: true });
  }, 60_000);

  it('never writes the private key into a repository or over another key', async () => {
    await expect(catalogCommand({ positional: ['new-key'], flags: { out: path.join(packageDir, 'k.pem') } }, deps())).rejects.toThrow('outside every git repository');
    await expect(catalogCommand({ positional: ['new-key'], flags: { out: path.join(work, 'catalog.pem') } }, deps())).rejects.toThrow('already exists');
    await catalogCommand({ positional: ['new-key'], flags: { out: path.join(work, 'new.pem') } }, deps());
    expect(lines.join('\n')).not.toContain('PRIVATE KEY');
  });
});

it('keeps publish-platform a dry run free of the catalog', async () => {
  let updated = false;
  await publishPlatformCommand({ positional: [], flags: { 'dry-run': true, version: '9.0.0' } }, {
    tags: ['v0.0.51'], log: () => undefined, updateCatalog: async () => { updated = true; },
  });
  expect(updated).toBe(false);
});
