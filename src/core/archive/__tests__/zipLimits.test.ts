import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import {
  assertZipWithinLimits,
  FILE_MANAGER_ZIP_LIMITS,
  openZipWithinLimits,
  PACKAGE_ZIP_LIMITS,
  ZipLimitError,
} from '../zipLimits';
import { PACKAGE_ARTIFACT_MAX_BYTES } from '../../packages/packageArtifactLimits';

const MB = 1024 * 1024;
const SMALL = { maxEntries: 3, maxTotalBytes: 1000, maxRatio: 100 };

const zipOf = (files: Record<string, string | Buffer>): Buffer => {
  const zip = new AdmZip();
  for (const [name, data] of Object.entries(files)) zip.addFile(name, Buffer.from(data));
  return zip.toBuffer();
};

describe('ZIP limits', () => {
  it('opens a normal archive and leaves it usable', () => {
    const zip = openZipWithinLimits(zipOf({ 'a.txt': 'one', 'فارسی/b.txt': 'two' }), SMALL);
    expect(zip.readAsText('فارسی/b.txt')).toBe('two');
    zip.addFile('c.txt', Buffer.from('three'));
    expect(new AdmZip(zip.toBuffer()).readAsText('c.txt')).toBe('three');
  });

  it('refuses too many entries and too many bytes', () => {
    const many = zipOf({ a: '1', b: '2', c: '3', d: '4' });
    expect(() => openZipWithinLimits(many, SMALL)).toThrow(ZipLimitError);
    expect(() => openZipWithinLimits(zipOf({ a: 'x'.repeat(600), b: 'y'.repeat(600) }), SMALL)).toThrow(ZipLimitError);
  });

  it('refuses an archive that packs far better than real files do', () => {
    const dense = zipOf({ 'zeros.bin': Buffer.alloc(11 * MB) });
    expect(() => openZipWithinLimits(dense, FILE_MANAGER_ZIP_LIMITS)).toThrow(/times its size/);
    expect(() => openZipWithinLimits(dense, PACKAGE_ZIP_LIMITS)).toThrow(/times its size/);
    // A small one does no harm.
    expect(() => openZipWithinLimits(zipOf({ 'zeros.bin': Buffer.alloc(MB) }), FILE_MANAGER_ZIP_LIMITS)).not.toThrow();
  });

  it('refuses symbolic links', () => {
    const zip = new AdmZip();
    zip.addFile('link', Buffer.from('/etc/passwd'));
    zip.getEntry('link')!.attr = (0o120777 << 16) >>> 0;
    expect(() => openZipWithinLimits(zip.toBuffer(), FILE_MANAGER_ZIP_LIMITS)).toThrow(/symbolic link/);
    expect(() => assertZipWithinLimits(new AdmZip(zip.toBuffer()), FILE_MANAGER_ZIP_LIMITS)).toThrow(/symbolic link/);
  });

  it('refuses names that are too long or too deep before the folder list is built', () => {
    expect(() => openZipWithinLimits(zipOf({ [`${'a/'.repeat(300)}f`]: 'x' }), FILE_MANAGER_ZIP_LIMITS)).toThrow(/too deep/);
    expect(() => openZipWithinLimits(zipOf({ ['a'.repeat(2000)]: 'x' }), FILE_MANAGER_ZIP_LIMITS)).toThrow(/too long/);
  });

  it('does not unpack an entry past the size it declares', () => {
    const buffer = zipOf({ 'liar.txt': 'x'.repeat(100_000) });
    // Central directory record: signature PK\1\2, unpacked size at offset 24.
    const record = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    buffer.writeUInt32LE(10, record + 24);
    const zip = openZipWithinLimits(buffer, SMALL);
    expect(() => zip.getEntry('liar.txt')!.getData()).toThrow();
  });

  it('gives packages room above their upload limit', () => {
    expect(PACKAGE_ZIP_LIMITS.maxTotalBytes).toBeGreaterThanOrEqual(PACKAGE_ARTIFACT_MAX_BYTES * 4);
  });
});
