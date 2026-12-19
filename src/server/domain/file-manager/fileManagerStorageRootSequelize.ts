import { randomUUID } from 'node:crypto';
import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize, controlPlaneSequelizeSyncOptions } from '../../db/controlPlaneSequelize';
import { FILE_MANAGER_WORKSPACE_DIR, normalizeFileManagerRelativePath } from './pathScope';

const DEFAULT_STORAGE_ROOT_PATH = normalizeFileManagerRelativePath(`${FILE_MANAGER_WORKSPACE_DIR}/assets`);

export type FileManagerStorageRootRow = {
  id: string;
  slug: string;
  label: string;
  relativePath: string;
  sortOrder: number;
  enabled: boolean;
  note: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

type FileManagerStorageRootModel = Model<FileManagerStorageRootRow, Partial<FileManagerStorageRootRow>> & FileManagerStorageRootRow;

let cachedModel: ModelStatic<FileManagerStorageRootModel> | null = null;

export const getFileManagerStorageRootModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<FileManagerStorageRootModel> => {
  if (cachedModel && cachedModel.sequelize === sequelize) {
    return cachedModel;
  }
  cachedModel = sequelize.define<FileManagerStorageRootModel>(
    'BaseFileManagerStorageRoot',
    {
      id: { type: DataTypes.STRING(36), primaryKey: true },
      slug: { type: DataTypes.STRING(64), allowNull: false },
      label: { type: DataTypes.STRING(255), allowNull: false },
      relativePath: { type: DataTypes.STRING(1024), allowNull: false, field: 'relative_path' },
      sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'sort_order' },
      enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      note: { type: DataTypes.STRING(1024), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: true, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
    },
    {
      tableName: 'base_file_manager_storage_roots',
      timestamps: false,
    },
  );
  return cachedModel;
};

export const ensureFileManagerStorageRootTable = async (): Promise<void> => {
  const sequelize = getControlPlaneSequelize();
  const model = getFileManagerStorageRootModel(sequelize);
  await model.sync(controlPlaneSequelizeSyncOptions(sequelize));
  const existing = await model.count();
  if (existing > 0) {
    return;
  }
  const now = new Date();
  await model.create({
    id: randomUUID(),
    slug: 'workspace-assets',
    label: 'Workspace assets',
    relativePath: DEFAULT_STORAGE_ROOT_PATH,
    sortOrder: 0,
    enabled: true,
    note: null,
    createdAt: now,
    updatedAt: now,
  });
};