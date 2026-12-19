import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #31 — the File Store: one row per stored file, with its owner. The bytes live on disk under
 * `workspace/files/` (`storage_key`); messages and tools hold the `file_key`, never the bytes.
 * Listed in CONTROL_PLANE_TABLE_MODELS (init creates the table when it is missing); never synced.
 */
export type StoredFileAttributes = {
  id: string;
  fileKey: string;
  ownerUserId: string;
  purpose: string;
  name: string;
  mimeType: string;
  sizeBytes: string;
  sha256: string;
  storageKey: string;
  createdAt: Date | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getStoredFileModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<StoredFileAttributes>> =>
  defineControlPlaneTableModel<Row<StoredFileAttributes>>(sequelize, 'BaseFile', 'base_files', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    fileKey: { type: DataTypes.STRING(64), allowNull: false, field: 'file_key' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    purpose: { type: DataTypes.STRING(40), allowNull: false },
    name: { type: DataTypes.STRING(260), allowNull: false },
    mimeType: { type: DataTypes.STRING(120), allowNull: false, field: 'mime_type' },
    sizeBytes: { type: DataTypes.BIGINT, allowNull: false, field: 'size_bytes' },
    sha256: { type: DataTypes.STRING(64), allowNull: false },
    storageKey: { type: DataTypes.STRING(400), allowNull: false, field: 'storage_key' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  });
