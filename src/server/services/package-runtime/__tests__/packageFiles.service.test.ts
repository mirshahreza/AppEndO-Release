import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ensurePackageRuntimeFiles,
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

  it('has nothing to open without a zip or a manifest in the runtime folder', () => {
    const runtimes = tempDir();
    fs.mkdirSync(path.join(runtimes, 'demo', '1.0.0', 'ui'), { recursive: true });
    expect(ensurePackageRuntimeFiles('demo', '1.0.0', { runtimesRoot: runtimes, artifactPath: null })).toBeNull();
  });
});
