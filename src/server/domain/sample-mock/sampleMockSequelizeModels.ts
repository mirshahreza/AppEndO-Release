import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * Sample mock tables. Listed in CONTROL_PLANE_TABLE_MODELS (ensureSampleMockSchema patches them);
 * never synced.
 */

type AuditColumns = {
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export type SampleMockStatusAttributes = AuditColumns & {
  id: string;
  code: string;
  title: string;
  sortOrder: number;
};

export type SampleMockPersonAttributes = AuditColumns & {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
};

export type SampleMockTagAttributes = AuditColumns & {
  id: string;
  slug: string;
  title: string;
};

export type SampleMockRecordAttributes = AuditColumns & {
  id: string;
  code: string;
  title: string;
  subtitle: string | null;
  website: string | null;
  photo: string | null;
  parentId: string | null;
  statusId: string;
  ownerId: string | null;
  sortOrder: number;
  locked: boolean;
  active: boolean;
  latitude: number | null;
  longitude: number | null;
  approvedAt: Date | null;
  approvedBy: string | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  unlockedAt: Date | null;
  unlockedBy: string | null;
};

export type SampleMockDetailAttributes = AuditColumns & {
  id: string;
  recordId: string;
  city: string;
  note: string | null;
};

export type SampleMockCommentAttributes = AuditColumns & {
  id: string;
  recordId: string;
  authorId: string | null;
  body: string;
};

export type SampleMockRecordTagAttributes = {
  recordId: string;
  tagId: string;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

const auditAttributes = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
  updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
  updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
});

const idAttribute = () => ({ type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true });

export const getSampleMockStatusModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockStatusAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockStatusAttributes>>(sequelize, 'BaseSampleMockStatus', 'base_sample_mock_statuses', {
    id: idAttribute(),
    code: { type: DataTypes.STRING(1000), allowNull: false },
    title: { type: DataTypes.STRING(1000), allowNull: false },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'sort_order' },
    ...auditAttributes(),
  });

export const getSampleMockPersonModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockPersonAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockPersonAttributes>>(sequelize, 'BaseSampleMockPerson', 'base_sample_mock_people', {
    id: idAttribute(),
    username: { type: DataTypes.STRING(1000), allowNull: false },
    displayName: { type: DataTypes.STRING(1000), allowNull: false, field: 'display_name' },
    email: { type: DataTypes.STRING(1000), allowNull: true },
    ...auditAttributes(),
  });

export const getSampleMockTagModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockTagAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockTagAttributes>>(sequelize, 'BaseSampleMockTag', 'base_sample_mock_tags', {
    id: idAttribute(),
    slug: { type: DataTypes.STRING(1000), allowNull: false },
    title: { type: DataTypes.STRING(1000), allowNull: false },
    ...auditAttributes(),
  });

export const getSampleMockRecordModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockRecordAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockRecordAttributes>>(sequelize, 'BaseSampleMockRecord', 'base_sample_mock_records', {
    id: idAttribute(),
    code: { type: DataTypes.STRING(1000), allowNull: false },
    title: { type: DataTypes.STRING(1000), allowNull: false },
    subtitle: { type: DataTypes.STRING(1000), allowNull: true },
    website: { type: DataTypes.STRING(1000), allowNull: true },
    photo: { type: DataTypes.TEXT, allowNull: true },
    parentId: { type: DataTypes.BIGINT, allowNull: true, field: 'parent_id' },
    statusId: { type: DataTypes.BIGINT, allowNull: false, field: 'status_id' },
    ownerId: { type: DataTypes.BIGINT, allowNull: true, field: 'owner_id' },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'sort_order' },
    locked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    latitude: { type: DataTypes.FLOAT, allowNull: true },
    longitude: { type: DataTypes.FLOAT, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true, field: 'approved_at' },
    approvedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'approved_by' },
    lockedAt: { type: DataTypes.DATE, allowNull: true, field: 'locked_at' },
    lockedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'locked_by' },
    unlockedAt: { type: DataTypes.DATE, allowNull: true, field: 'unlocked_at' },
    unlockedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'unlocked_by' },
    ...auditAttributes(),
  });

export const getSampleMockDetailModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockDetailAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockDetailAttributes>>(sequelize, 'BaseSampleMockDetail', 'base_sample_mock_details', {
    id: idAttribute(),
    recordId: { type: DataTypes.BIGINT, allowNull: false, field: 'record_id' },
    city: { type: DataTypes.STRING(1000), allowNull: false },
    note: { type: DataTypes.STRING(1000), allowNull: true },
    ...auditAttributes(),
  });

export const getSampleMockCommentModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockCommentAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockCommentAttributes>>(sequelize, 'BaseSampleMockComment', 'base_sample_mock_comments', {
    id: idAttribute(),
    recordId: { type: DataTypes.BIGINT, allowNull: false, field: 'record_id' },
    authorId: { type: DataTypes.BIGINT, allowNull: true, field: 'author_id' },
    body: { type: DataTypes.STRING(1000), allowNull: false },
    ...auditAttributes(),
  });

export const getSampleMockRecordTagModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SampleMockRecordTagAttributes>> =>
  defineControlPlaneTableModel<Row<SampleMockRecordTagAttributes>>(
    sequelize,
    'BaseSampleMockRecordTag',
    'base_sample_mock_record_tags',
    {
      recordId: { type: DataTypes.BIGINT, primaryKey: true, field: 'record_id' },
      tagId: { type: DataTypes.BIGINT, primaryKey: true, field: 'tag_id' },
    },
  );
