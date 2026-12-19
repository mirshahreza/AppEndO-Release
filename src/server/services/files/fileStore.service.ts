import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { runtimeDirs } from '../../../core/runtime/runtimePaths';
import { storedFileRepository, type StoredFileRecord } from '../../domain/files/storedFileRepository';

/**
 * #31 — the File Store. A file is saved once with an owner and gets a stable `fileKey`; messages,
 * tools and records hold that key, never the bytes. Only the owner may read a file.
 */

let rootDir = runtimeDirs.files;

/** Tests only: keep the bytes in a temporary folder. */
export const configureFileStoreRootForTests = (dir: string | null): void => {
  rootDir = dir ?? runtimeDirs.files;
};

export class FileStoreError extends Error {
  constructor(public readonly code: 'FILE_NOT_FOUND' | 'FILE_EMPTY', message: string) {
    super(message);
    this.name = 'FileStoreError';
  }
}

export type StoredFile = Pick<StoredFileRecord, 'fileKey' | 'name' | 'mimeType' | 'sizeBytes' | 'createdAt'>;

const safeName = (name: string): string => name.replace(/[\\/\u0000-\u001f]+/g, '_').trim().slice(0, 200) || 'file';

const fullPath = (storageKey: string): string => {
  const resolved = path.resolve(rootDir, storageKey);
  if (!resolved.startsWith(path.resolve(rootDir) + path.sep)) {
    throw new FileStoreError('FILE_NOT_FOUND', 'The file is not in the File Store.');
  }
  return resolved;
};

export const saveStoredFile = async (input: {
  ownerUserId: number;
  purpose: string;
  name: string;
  mimeType: string;
  bytes: Buffer;
}): Promise<StoredFile> => {
  if (!input.bytes.byteLength) throw new FileStoreError('FILE_EMPTY', 'The file is empty.');
  const fileKey = crypto.randomUUID();
  const now = new Date();
  const storageKey = path.join(String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'), fileKey);
  const target = fullPath(storageKey);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, input.bytes, { flag: 'wx' });
  const record = {
    fileKey,
    ownerUserId: input.ownerUserId,
    purpose: input.purpose,
    name: safeName(input.name),
    mimeType: input.mimeType,
    sizeBytes: input.bytes.byteLength,
    sha256: crypto.createHash('sha256').update(input.bytes).digest('hex'),
    storageKey,
  };
  try {
    await storedFileRepository.create(record);
  } catch (error) {
    await fs.rm(target, { force: true });
    throw error;
  }
  return { fileKey, name: record.name, mimeType: record.mimeType, sizeBytes: record.sizeBytes, createdAt: now.toISOString() };
};

/** The file's details when `userId` may read it (its owner); otherwise null, as if it did not exist. */
export const findStoredFileForUser = async (fileKey: string, userId: number): Promise<StoredFileRecord | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(fileKey)) return null;
  const record = await storedFileRepository.findByKey(fileKey);
  return record && record.ownerUserId === userId ? record : null;
};

export const readStoredFileBytes = async (record: StoredFileRecord): Promise<Buffer> => {
  try {
    return await fs.readFile(fullPath(record.storageKey));
  } catch {
    throw new FileStoreError('FILE_NOT_FOUND', 'The file bytes are missing from the File Store.');
  }
};

/**
 * #31 decision 27 — deletes these files: rows first, then the bytes. Missing bytes are not an
 * error (the row was the only way to reach them).
 */
export const deleteStoredFiles = async (records: readonly StoredFileRecord[]): Promise<number> => {
  if (records.length === 0) return 0;
  const deleted = await storedFileRepository.deleteByKeys(records.map((record) => record.fileKey));
  for (const record of records) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await fs.rm(fullPath(record.storageKey), { force: true });
    } catch {
      // A storage key outside the store is never removed.
    }
  }
  return deleted;
};
