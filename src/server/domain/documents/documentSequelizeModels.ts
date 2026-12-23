import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/** #203 — documents the assistant can find and read (`base_documents`, changes/0035). `roles` is a JSON list. */
export type DocumentAttributes = {
  id: string;
  documentKey: string;
  ownerUserId: string;
  scope: string;
  roles: string | null;
  title: string;
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  bodyText: string;
  searchText: string;
  isCut: boolean;
  createdAt: Date;
};

type Row = Model<DocumentAttributes, Partial<DocumentAttributes>> & DocumentAttributes;

export const getDocumentModel = (sequelize: Sequelize = getControlPlaneSequelize()): ModelStatic<Row> => (
  defineControlPlaneTableModel<Row>(sequelize, 'BaseDocument', 'base_documents', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    documentKey: { type: DataTypes.STRING(36), allowNull: false, field: 'document_key' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    scope: { type: DataTypes.STRING(16), allowNull: false },
    roles: { type: DataTypes.TEXT, allowNull: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    fileKey: { type: DataTypes.STRING(64), allowNull: false, field: 'file_key' },
    fileName: { type: DataTypes.STRING(260), allowNull: false, field: 'file_name' },
    mimeType: { type: DataTypes.STRING(120), allowNull: false, field: 'mime_type' },
    sizeBytes: { type: DataTypes.BIGINT, allowNull: false, field: 'size_bytes' },
    bodyText: { type: DataTypes.TEXT, allowNull: false, field: 'body_text' },
    searchText: { type: DataTypes.TEXT, allowNull: false, field: 'search_text' },
    isCut: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_cut' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  })
);
