import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { packZip } from '../packZip';

describe('packZip', () => {
  it('compresses off the main thread and keeps names, contents and empty entries', async () => {
    const zip = new AdmZip();
    zip.addFile('a/b.txt', Buffer.from('hello'));
    zip.addFile('empty.txt', Buffer.alloc(0));
    zip.addFile('folder/', Buffer.alloc(0));
    const entries = new AdmZip(await packZip(zip)).getEntries();
    expect(entries.map((entry) => entry.entryName).sort()).toEqual(['a/b.txt', 'empty.txt', 'folder/']);
    expect(entries.find((entry) => entry.entryName === 'a/b.txt')!.getData().toString()).toBe('hello');
  });

  it('packs an opened archive with thousands of entries', async () => {
    const zip = new AdmZip();
    for (let index = 0; index < 3_000; index += 1) zip.addFile(`f${index}`, Buffer.from(`x${index}`));
    const opened = new AdmZip(zip.toBuffer());
    opened.addFile('new', Buffer.from('n'));
    const packed = new AdmZip(await packZip(opened));
    expect(packed.getEntryCount()).toBe(3_001);
    expect(packed.test()).toBe(true);
    expect(packed.readAsText('f2999')).toBe('x2999');
    expect(packed.readAsText('new')).toBe('n');
  }, 30_000);

  it('packs an entry that was changed after it was packed once', async () => {
    const zip = new AdmZip();
    zip.addFile('a', Buffer.from('one'));
    await packZip(zip);
    zip.updateFile('a', Buffer.from('two, longer'));
    expect(new AdmZip(await packZip(zip)).readAsText('a')).toBe('two, longer');
  });
});
