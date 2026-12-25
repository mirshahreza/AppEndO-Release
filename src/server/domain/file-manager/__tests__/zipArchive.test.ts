import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileManagerService } from '../../../services/file-manager.service';
import {
  buildZipEntryTree,
  deleteZipEntryTree,
  moveZipEntryToPath,
  renameZipEntryInArchive,
  validateZipInternalEntryPath,
} from '../zipArchive';

describe('zipArchive', () => {
  it('validates internal zip entry paths', () => {
    expect(validateZipInternalEntryPath('folder/file.txt')).toEqual({
      ok: true,
      normalized: 'folder/file.txt',
    });
    expect(validateZipInternalEntryPath('../escape.txt').ok).toBe(false);
  });

  it('builds a nested zip entry tree', () => {
    const zip = new AdmZip();
    zip.addFile('readme.txt', Buffer.from('hello'));
    zip.addFile('nested/child.txt', Buffer.from('child'));
    zip.addFile('nested/deep/grand.txt', Buffer.from('deep'));

    const tree = buildZipEntryTree(zip);
    expect(tree).toHaveLength(2);
    expect(tree.find((entry) => entry.name === 'nested')?.children).toHaveLength(2);
  });

  it('moves and renames entries inside a zip archive', () => {
    const zip = new AdmZip();
    zip.addFile('alpha.txt', Buffer.from('a'));
    zip.addFile('folder/beta.txt', Buffer.from('b'));

    const moved = moveZipEntryToPath(zip, 'alpha.txt', 'folder/alpha.txt');
    expect(moved.ok).toBe(true);
    expect(zip.getEntry('alpha.txt')).toBeNull();
    expect(zip.getEntry('folder/alpha.txt')?.getData().toString('utf8')).toBe('a');

    const renamed = renameZipEntryInArchive(zip, 'folder/beta.txt', 'gamma.txt');
    expect(renamed.ok).toBe(true);
    expect(zip.getEntry('folder/gamma.txt')?.getData().toString('utf8')).toBe('b');
  });

  it('deletes a folder subtree from a zip archive', () => {
    const zip = new AdmZip();
    zip.addFile('keep.txt', Buffer.from('keep'));
    zip.addFile('remove/me.txt', Buffer.from('gone'));
    zip.addFile('remove/nested/leaf.txt', Buffer.from('gone'));

    const removed = deleteZipEntryTree(zip, 'remove');
    expect(removed).toBeGreaterThan(0);
    expect(zip.getEntry('keep.txt')).not.toBeNull();
    expect(zip.getEntry('remove/me.txt')).toBeNull();
    expect(zip.getEntry('remove/nested/leaf.txt')).toBeNull();
  });
});

describe('archives from outside (#327 R4)', () => {
  const service = new FileManagerService();
  const originalCwd = process.cwd();
  let dir = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-fm-zip-'));
    fs.mkdirSync(path.join(dir, 'workspace'));
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const write = (name: string, zip: AdmZip): void => { zip.writeZip(path.join(dir, 'workspace', name)); };
  const files = (): string[] => fs.readdirSync(path.join(dir, 'workspace')).sort();

  it('extracts a normal archive and leaves no temporary folder', async () => {
    const zip = new AdmZip();
    zip.addFile('a/b.txt', Buffer.from('hello'));
    write('ok.zip', zip);
    expect(await service.extractZipArchive('workspace/ok.zip', 'workspace')).toMatchObject({ ok: true });
    expect(files()).toEqual(['ok', 'ok.zip']);
    expect(fs.readFileSync(path.join(dir, 'workspace/ok/a/b.txt'), 'utf8')).toBe('hello');
  });

  it('refuses a ZIP bomb with 413 before unpacking, for extracting and for looking inside', async () => {
    const zip = new AdmZip();
    zip.addFile('zeros.txt', Buffer.alloc(11 * 1024 * 1024));
    write('bomb.zip', zip);
    expect(await service.extractZipArchive('workspace/bomb.zip', 'workspace')).toMatchObject({ ok: false, status: 413 });
    expect(await service.readZipEntryContent('workspace/bomb.zip', 'zeros.txt', 'workspace')).toMatchObject({ ok: false, status: 413 });
    expect(files()).toEqual(['bomb.zip']);
  });

  it('leaves nothing behind when an entry is damaged', async () => {
    const zip = new AdmZip();
    zip.addFile('first.txt', Buffer.from('fine'));
    zip.addFile('second.txt', Buffer.from('x'.repeat(5000)));
    const bytes = zip.toBuffer();
    bytes.writeUInt32LE(10, bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
    fs.writeFileSync(path.join(dir, 'workspace', 'bad.zip'), bytes);
    expect(await service.extractZipArchive('workspace/bad.zip', 'workspace')).toMatchObject({ ok: false, status: 400 });
    expect(files()).toEqual(['bad.zip']);
  });
});
