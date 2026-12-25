import AdmZip from 'adm-zip';

/**
 * The one place that decides whether a ZIP from outside may be opened (#327 R4). Every check reads
 * the archive's directory only, before anything is unpacked. adm-zip never unpacks an entry past the
 * size its directory names, so a file that lies about its size fails instead of growing.
 */

export class ZipLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipLimitError';
  }
}

export type ZipLimits = {
  maxEntries: number;
  /** Sum of all entries once unpacked. */
  maxTotalBytes: number;
  /** Unpacked size over packed size, for the whole archive. */
  maxRatio: number;
};

const MB = 1024 * 1024;

export const FILE_MANAGER_ZIP_LIMITS: ZipLimits = { maxEntries: 10_000, maxTotalBytes: 500 * MB, maxRatio: 100 };

/**
 * Packages may be 512 MB packed (`PACKAGE_ARTIFACT_MAX_BYTES`) and carry seed SQL, which packs very
 * well, next to pictures, which do not. So: 2 GB unpacked, four times the upload cap; 50,000 files;
 * and a ratio of 200, above what text reaches in practice and far under the 1,000 of a ZIP bomb.
 */
export const PACKAGE_ZIP_LIMITS: ZipLimits = { maxEntries: 50_000, maxTotalBytes: 2048 * MB, maxRatio: 200 };

/** A few small, very regular files may pack better than the ratio allows; this much does no harm. */
const RATIO_FREE_BYTES = 10 * MB;
const MAX_NAME_BYTES = 1024;
const MAX_FOLDER_DEPTH = 64;
/** adm-zip keeps the path of every parent folder of every entry; this bounds their total length. */
const MAX_FOLDER_PATH_BYTES = 64 * MB;

const UNIX_TYPE_MASK = 0o170000;
const UNIX_SYMLINK = 0o120000;

const isSymlink = (attr: number): boolean => ((attr >>> 16) & UNIX_TYPE_MASK) === UNIX_SYMLINK;

/** Throws `ZipLimitError` when the archive is too large once unpacked, too dense, or holds a link. */
export function assertZipWithinLimits(zip: AdmZip, limits: ZipLimits): void {
  // Asked first: this number is known before the entries are read.
  if (zip.getEntryCount() > limits.maxEntries) {
    throw new ZipLimitError(`The archive has more than ${limits.maxEntries} entries.`);
  }
  let packed = 0;
  let unpacked = 0;
  for (const entry of zip.getEntries()) {
    if (isSymlink(entry.header.attr)) {
      throw new ZipLimitError(`The archive contains a symbolic link: "${entry.entryName.slice(0, 200)}".`);
    }
    packed += entry.header.compressedSize;
    // A stored entry gives back its packed bytes, whatever size it names.
    unpacked += Math.max(entry.header.size, entry.header.method === 0 ? entry.header.compressedSize : 0);
    if (unpacked > limits.maxTotalBytes) {
      throw new ZipLimitError(`The archive is larger than ${Math.floor(limits.maxTotalBytes / MB)} MB once unpacked.`);
    }
  }
  if (unpacked > RATIO_FREE_BYTES && unpacked > packed * limits.maxRatio) {
    throw new ZipLimitError(`The archive unpacks to more than ${limits.maxRatio} times its size.`);
  }
}

/**
 * Opens a ZIP and checks it. Throws `ZipLimitError` for one over the limits and adm-zip's own error
 * for one that cannot be read. Names are checked while adm-zip reads them, because a single very deep
 * name already makes it build thousands of folder paths.
 */
export function openZipWithinLimits(input: Buffer | string, limits: ZipLimits): AdmZip {
  let isLoading = true;
  let folderPathBytes = 0;
  const decoder = {
    efs: true,
    encode: (text: string): Buffer => Buffer.from(text, 'utf8'),
    decode: (raw: Buffer | Uint8Array): string => {
      if (isLoading) {
        let depth = 0;
        for (const byte of raw) if (byte === 0x2f) depth += 1;
        folderPathBytes += depth * raw.length;
        if (raw.length > MAX_NAME_BYTES || depth > MAX_FOLDER_DEPTH || folderPathBytes > MAX_FOLDER_PATH_BYTES) {
          throw new ZipLimitError('The archive has file names that are too long or too deep.');
        }
      }
      return Buffer.from(raw).toString('utf8');
    },
  };
  const zip = new AdmZip(input, { decoder });
  assertZipWithinLimits(zip, limits);
  isLoading = false;
  return zip;
}
