import { Op, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getStoredFileModel, type StoredFileAttributes } from './storedFileSequelizeModels';

export type StoredFileRecord = {
  fileKey: string;
  ownerUserId: number;
  purpose: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageKey: string;
  createdAt: string | null;
};

let testSequelize: Sequelize | null = null;

/** Tests only: point the repository at an in-memory database. */
export const configureStoredFileSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const model = () => getStoredFileModel(testSequelize ?? getControlPlaneSequelize());

const toRecord = (row: StoredFileAttributes): StoredFileRecord => ({
  fileKey: row.fileKey,
  ownerUserId: Number(row.ownerUserId),
  purpose: row.purpose,
  name: row.name,
  mimeType: row.mimeType,
  sizeBytes: Number(row.sizeBytes),
  sha256: row.sha256,
  storageKey: row.storageKey,
  createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
});

export const storedFileRepository = {
  async create(record: Omit<StoredFileRecord, 'createdAt'>): Promise<void> {
    await model().create({
      fileKey: record.fileKey,
      ownerUserId: String(record.ownerUserId),
      purpose: record.purpose,
      name: record.name,
      mimeType: record.mimeType,
      sizeBytes: String(record.sizeBytes),
      sha256: record.sha256,
      storageKey: record.storageKey,
    });
  },

  async findByKey(fileKey: string): Promise<StoredFileRecord | null> {
    const row = await model().findOne({ where: { fileKey }, raw: true });
    return row ? toRecord(row) : null;
  },

  /** #31 decision 27 — the files with these keys (any owner). */
  async findByKeys(fileKeys: readonly string[]): Promise<StoredFileRecord[]> {
    if (fileKeys.length === 0) return [];
    const rows = await model().findAll({ where: { fileKey: { [Op.in]: [...fileKeys] } }, raw: true });
    return rows.map(toRecord);
  },

  /** #31 decision 27 — deletes the rows of these files; the caller removes the bytes. */
  async deleteByKeys(fileKeys: readonly string[]): Promise<number> {
    if (fileKeys.length === 0) return 0;
    return model().destroy({ where: { fileKey: { [Op.in]: [...fileKeys] } } });
  },
};
