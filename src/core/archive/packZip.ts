import { promisify } from 'node:util';
import { deflateRaw } from 'node:zlib';
import type AdmZip from 'adm-zip';

const deflateRawAsync = promisify(deflateRaw);

/** What adm-zip sets on an entry whose content was set after the archive was opened or made. */
type ChangedHeader = { changed?: boolean; compressedSize: number };

/**
 * The archive's bytes. New and changed entries are compressed in zlib's threads first, so packing does not stop the
 * server. `toBufferPromise` of adm-zip 0.6 is no way to do that: with entries of an opened archive it throws outside
 * its promise, and it recurses once per entry.
 */
export const packZip = async (zip: AdmZip): Promise<Buffer> => {
  for (const entry of zip.getEntries()) {
    const header = entry.header as unknown as ChangedHeader;
    if (entry.isDirectory || !header.changed) continue;
    const data = entry.getData();
    if (data.length === 0) continue;
    const compressed = await deflateRawAsync(data);
    entry.getCompressedData = () => {
      header.compressedSize = compressed.length;
      return compressed;
    };
  }
  return zip.toBuffer();
};
