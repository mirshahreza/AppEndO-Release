import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getStoredFileModel } from '../../../domain/files/storedFileSequelizeModels';
import { configureStoredFileSequelizeForTests } from '../../../domain/files/storedFileRepository';
import {
  configureFileStoreRootForTests,
  findStoredFileForUser,
  readStoredFileBytes,
  saveStoredFile,
} from '../fileStore.service';

let sequelize: Sequelize;
let root: string;

beforeEach(async () => {
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureStoredFileSequelizeForTests(sequelize);
  await getStoredFileModel(sequelize).sync();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-store-'));
  configureFileStoreRootForTests(root);
});

afterEach(async () => {
  configureStoredFileSequelizeForTests(null);
  configureFileStoreRootForTests(null);
  await sequelize.close();
  await fs.rm(root, { recursive: true, force: true });
});

describe('#31 File Store', () => {
  it('stores a file once and reads it back by reference for its owner only', async () => {
    const stored = await saveStoredFile({ ownerUserId: 7, purpose: 'chat', name: '../report.txt', mimeType: 'text/plain', bytes: Buffer.from('hello') });
    expect(stored).toMatchObject({ name: '.._report.txt', mimeType: 'text/plain', sizeBytes: 5 });

    const record = await findStoredFileForUser(stored.fileKey, 7);
    expect(record).toMatchObject({ ownerUserId: 7, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect((await readStoredFileBytes(record!)).toString()).toBe('hello');

    expect(await findStoredFileForUser(stored.fileKey, 8)).toBeNull();
    expect(await findStoredFileForUser('../../etc/passwd', 7)).toBeNull();
  });

  it('refuses an empty file', async () => {
    await expect(saveStoredFile({ ownerUserId: 7, purpose: 'chat', name: 'a.txt', mimeType: 'text/plain', bytes: Buffer.alloc(0) }))
      .rejects.toThrow(/empty/);
  });
});
