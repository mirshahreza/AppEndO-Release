import { DataTypes, type FindOptions, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { fromDbDate } from '../../db/controlPlaneDbValues';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';
import { controlPlaneAuditAttributes, type ControlPlaneAuditColumns } from '../../db/controlPlaneAuditAttributes';

/** `base_info` and `base_contact_messages`. Listed in CONTROL_PLANE_TABLE_MODELS. */

export type BaseInfoAttributes = ControlPlaneAuditColumns & {
  id: string;
  parentId: string | null;
  title: string | null;
  shortName: string | null;
  /** DECIMAL: SQL Server and PostgreSQL return it as a string. */
  viewOrder: number | string | null;
  note: string | null;
  metadata: string | null;
  value: number | null;
  isActive: boolean;
  uiColor: string | null;
  uiHtml: string | null;
};

export type ContactMessageAttributes = ControlPlaneAuditColumns & {
  id: string;
  topicCode: string;
  title: string;
  note: string;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getBaseInfoModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<BaseInfoAttributes>> =>
  defineControlPlaneTableModel<Row<BaseInfoAttributes>>(sequelize, 'BaseInfo', 'base_info', {
    id: { type: DataTypes.STRING(1000), primaryKey: true },
    parentId: { type: DataTypes.STRING(1000), allowNull: true, field: 'parent_id' },
    title: { type: DataTypes.STRING(1000), allowNull: true },
    shortName: { type: DataTypes.STRING(1000), allowNull: true, field: 'short_name' },
    viewOrder: { type: DataTypes.DECIMAL, allowNull: true, field: 'view_order' },
    note: { type: DataTypes.TEXT, allowNull: true },
    metadata: { type: DataTypes.TEXT, allowNull: true },
    value: { type: DataTypes.INTEGER, allowNull: true },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' },
    uiColor: { type: DataTypes.STRING(1000), allowNull: true, field: 'ui_color' },
    uiHtml: { type: DataTypes.TEXT, allowNull: true, field: 'ui_html' },
    ...controlPlaneAuditAttributes(),
  });

export const getContactMessageModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ContactMessageAttributes>> =>
  defineControlPlaneTableModel<Row<ContactMessageAttributes>>(sequelize, 'BaseContactMessage', 'base_contact_messages', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    topicCode: { type: DataTypes.STRING(1000), allowNull: false, field: 'topic_code' },
    title: { type: DataTypes.STRING(1000), allowNull: false },
    note: { type: DataTypes.STRING(1000), allowNull: false },
    ...controlPlaneAuditAttributes(),
  });

/** Reads a boolean column from any dialect (SQLite and MySQL return 0/1). */
export const baseInfoIsActive = (value: unknown): boolean => value === true || Number(value) === 1;

/** A `base_info` row as the repositories use it: numeric view order, boolean flag, `Date` audit times. */
export type BaseInfoRow = Omit<BaseInfoAttributes, 'viewOrder' | 'createdAt' | 'updatedAt'> & {
  viewOrder: number | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const toBaseInfoRow = (row: BaseInfoAttributes): BaseInfoRow => ({
  ...row,
  id: String(row.id),
  viewOrder: row.viewOrder === null || row.viewOrder === undefined ? null : Number(row.viewOrder),
  value: row.value === null || row.value === undefined ? null : Number(row.value),
  isActive: baseInfoIsActive(row.isActive),
  createdAt: fromDbDate(row.createdAt),
  createdBy: row.createdBy === null || row.createdBy === undefined ? null : String(row.createdBy),
  updatedAt: fromDbDate(row.updatedAt),
  updatedBy: row.updatedBy === null || row.updatedBy === undefined ? null : String(row.updatedBy),
});

/** `base_info` rows as `BaseInfoRow`, through the Sequelize model. */
export const findBaseInfoRows = async (
  options: FindOptions<BaseInfoAttributes> = {},
): Promise<BaseInfoRow[]> => {
  const rows = await getBaseInfoModel().findAll({ ...options, raw: true });
  return rows.map((row) => toBaseInfoRow(row as BaseInfoAttributes));
};

/** Base Info list order: view order, then id. */
export const BASE_INFO_ORDER: Array<[string, 'ASC' | 'DESC']> = [['viewOrder', 'ASC'], ['id', 'ASC']];
