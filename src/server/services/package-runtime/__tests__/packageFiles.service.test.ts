import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensurePackageRuntimeFiles,
  openPackageFiles,
  PackageFileChangedError,
  packageFilesAt,
} from '../packageFiles.service';

const temps: string[] = [];
const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-files-'));
  temps.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const writeZip = (file: string, entries: Record<string, string>): string => {
  const zip = new AdmZip();
  for (const [name, text] of Object.entries(entries)) zip.addFile(name, Buffer.from(text));
  zip.writeZip(file);
  return file;
};

describe('package files live in runtimes/<id>/<version>', () => {
  it('uses a runtime folder that has no zip beside it (copy-only deploys)', () => {
    const runtimes = tempDir();
    const root = path.join(runtimes, 'demo', '1.0.0');
    fs.mkdirSync(path.join(root, 'server'), { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), '{"id":"demo"}');
    fs.writeFileSync(path.join(root, 'server', 'main.cjs'), 'module.exports = {};');

    expect(ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: null })).toBe(root);
    expect(ensurePackageRuntimeFiles('demo', '2.0.0', { runtimesRoot: runtimes, artifactPath: null })).toBeNull();

    const files = packageFilesAt(root);
    expect(files.readJson('package.json')).toEqual({ id: 'demo' });
    expect(files.readText('server\\main.cjs')).toBe('module.exports = {};');
    expect(files.readText('./server/main.cjs')).toBe('module.exports = {};');
    expect(files.readText('server/missing.cjs')).toBeNull();
    expect(files.list()).toEqual(['package.json', 'server/main.cjs']);
  });

  it('never reads outside the runtime folder', () => {
    const base = tempDir();
    const root = path.join(base, 'demo', '1.0.0');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(base, 'secret.txt'), 'outside');
    const files = packageFilesAt(root);
    expect(files.readText('../../secret.txt')).toBeNull();
    expect(files.readText('/etc/passwd')).toBeNull();
  });

  it('completes a UI-only runtime folder from the zip, once per zip', () => {
    const base = tempDir();
    const runtimes = path.join(base, 'runtimes');
    const root = path.join(runtimes, 'demo', '1.0.0');
    fs.mkdirSync(path.join(root, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(root, 'ui', 'page.js'), 'old ui');
    const zipA = writeZip(path.join(base, 'a.zip'), {
      'package.json': '{"id":"demo"}',
      'ui/page.js': 'ui',
      'db/install/a.sql': 'select 1',
    });

    expect(ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: zipA })).toBe(root);
    const files = packageFilesAt(root);
    expect(files.readText('db/install/a.sql')).toBe('select 1');
    expect(files.readText('ui/page.js')).toBe('ui');

    // Same zip: nothing is extracted again.
    fs.writeFileSync(path.join(root, 'db', 'install', 'a.sql'), 'kept');
    ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: zipA });
    expect(files.readText('db/install/a.sql')).toBe('kept');

    // Same version reinstalled from another zip: its files replace the old ones entirely.
    const zipB = writeZip(path.join(base, 'b.zip'), { 'package.json': '{"id":"demo","v":2}', 'db/install/b.sql': 'select 2' });
    fs.utimesSync(zipB, new Date(), new Date(Date.now() + 5000));
    ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: zipB });
    expect(files.readText('db/install/a.sql')).toBeNull();
    expect(files.readText('db/install/b.sql')).toBe('select 2');
    expect(files.list()).toEqual(['db/install/b.sql', 'package.json']);
  });

  it('keeps the old files when the new zip cannot be unpacked', () => {
    const base = tempDir();
    const runtimes = path.join(base, 'runtimes');
    const root = path.join(runtimes, 'demo', '1.0.0');
    const good = writeZip(path.join(base, 'a.zip'), { 'package.json': '{"id":"demo"}' });
    ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: good });

    const zip = new AdmZip();
    zip.addFile('package.json', Buffer.from('{"id":"demo","v":2}'));
    zip.addFile('z.txt', Buffer.from('x'.repeat(5000)));
    const bytes = zip.toBuffer();
    // The last entry declares fewer bytes than it holds.
    bytes.writeUInt32LE(10, bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
    const bad = path.join(base, 'b.zip');
    fs.writeFileSync(bad, bytes);
    expect(() => ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: bad })).toThrow();
    expect(packageFilesAt(root).readJson('package.json')).toEqual({ id: 'demo' });
    expect(fs.readdirSync(runtimes)).toEqual(['demo']);
  });

  it('has nothing to open without a zip or a manifest in the runtime folder', () => {
    const runtimes = tempDir();
    fs.mkdirSync(path.join(runtimes, 'demo', '1.0.0', 'ui'), { recursive: true });
    expect(ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: null })).toBeNull();
  });
});

describe('what runs is what was installed (#327 P5)', () => {
  const storage = 'packages-storage';
  const zipPath = path.join(storage, 'artifacts', 'demo', '1.0.0.zip');
  const root = path.join(storage, 'runtimes', 'demo', '1.0.0');
  const main = path.join(root, 'server', 'main.cjs');
  const hashes = path.join(storage, 'manifests', 'demo', '1.0.0.files.json');
  const GOOD = { 'package.json': '{"id":"demo"}', 'server/main.cjs': 'good' };
  const cwd = process.cwd();
  const sha = () => createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
  const index = (artifactSha256: string) => fs.writeFileSync(path.join(storage, 'index.json'), JSON.stringify({
    packages: [{ packageId: 'demo', versions: [{ version: '1.0.0', artifactPath: 'artifacts/demo/1.0.0.zip', artifactSha256 }] }],
  }));
  const code = () => openPackageFiles('demo', '1.0.0')?.readCheckedText('server/main.cjs');

  beforeEach(() => {
    process.chdir(tempDir());
    fs.mkdirSync(path.dirname(zipPath), { recursive: true });
    writeZip(zipPath, GOOD);
    index(sha());
  });
  afterEach(() => process.chdir(cwd));

  it('refuses code that was changed in the runtime folder, also when the zip is gone', () => {
    expect(code()).toBe('good');
    fs.writeFileSync(main, 'evil');
    expect(code).toThrow(PackageFileChangedError);
    fs.rmSync(zipPath);
    expect(code).toThrow(PackageFileChangedError);
    fs.writeFileSync(path.join(root, 'server', 'added.cjs'), 'evil');
    expect(() => openPackageFiles('demo', '1.0.0')!.readCheckedText('server/added.cjs')).toThrow(PackageFileChangedError);
    // Files an admin may edit in Studio are still read.
    expect(openPackageFiles('demo', '1.0.0')!.readText('server/main.cjs')).toBe('evil');
  });

  it('checks a package installed before the hashes were kept', () => {
    code();
    fs.rmSync(hashes);
    fs.writeFileSync(main, 'evil');
    expect(code).toThrow(PackageFileChangedError);
  });

  it('is put right by a repair', () => {
    code();
    fs.writeFileSync(main, 'evil');
    ensurePackageRuntimeFiles('demo', '1.0.0', { restore: true });
    expect(code()).toBe('good');
  });

  it('never unpacks a zip that is not the one in the index', () => {
    const uploaded = sha();
    writeZip(zipPath, { ...GOOD, 'server/main.cjs': 'evil' });
    index(uploaded);
    expect(openPackageFiles('demo', '1.0.0')).toBeNull();
    writeZip(zipPath, GOOD);
    index(sha());
    expect(code()).toBe('good');
    writeZip(zipPath, { ...GOOD, 'server/main.cjs': 'evil and longer' });
    expect(code()).toBe('good');
  });

  it('runs a copy-only deploy, which has neither the zip nor the hashes', () => {
    code();
    fs.rmSync(zipPath);
    fs.rmSync(hashes);
    expect(code()).toBe('good');
  });
});
