import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';
import { controlPlaneAuditAttributes, type ControlPlaneAuditColumns } from '../../db/controlPlaneAuditAttributes';

/** `base_settings_attributes`, `base_users_attributes`, `base_roles_attributes`. Listed in CONTROL_PLANE_TABLE_MODELS. */

export type SettingsAttributeAttributes = ControlPlaneAuditColumns & {
  id: string;
  key: string;
  label: string | null;
  scope: string;
  sourceType: string;
  baseInfoRootId: string | null;
  profileField: string | null;
  dataType: string | null;
  cardinality: string;
  minSelections: number | null;
  maxSelections: number | null;
  visibility: string;
  isRequired: boolean;
  isActive: boolean;
  /** DECIMAL: SQL Server and PostgreSQL return it as a string. */
  viewOrder: number | string;
  userEditable: boolean;
  userEditPolicy: string;
  isBuiltin: boolean;
};

export type UserAttributeAttributes = ControlPlaneAuditColumns & {
  id: string;
  definitionId: string;
  userId: string;
  valueText: string | null;
};

export type RoleAttributeAttributes = ControlPlaneAuditColumns & {
  id: string;
  definitionId: string;
  roleName: string;
  valueText: string | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

const idAttribute = () => ({ type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true });

export const getSettingsAttributeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SettingsAttributeAttributes>> =>
  defineControlPlaneTableModel<Row<SettingsAttributeAttributes>>(sequelize, 'BaseSettingsAttribute', 'base_settings_attributes', {
    id: idAttribute(),
    key: { type: DataTypes.STRING(1000), allowNull: false },
    label: { type: DataTypes.STRING(1000), allowNull: true },
    scope: { type: DataTypes.STRING(1000), allowNull: false },
    sourceType: { type: DataTypes.STRING(1000), allowNull: false, field: 'source_type' },
    baseInfoRootId: { type: DataTypes.STRING(1000), allowNull: true, field: 'base_info_root_id' },
    profileField: { type: DataTypes.STRING(1000), allowNull: true, field: 'profile_field' },
    dataType: { type: DataTypes.STRING(1000), allowNull: true, field: 'data_type' },
    cardinality: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'single' },
    minSelections: { type: DataTypes.INTEGER, allowNull: true, field: 'min_selections' },
    maxSelections: { type: DataTypes.INTEGER, allowNull: true, field: 'max_selections' },
    visibility: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'BOTH' },
    isRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_required' },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' },
    viewOrder: { type: DataTypes.DECIMAL, allowNull: false, defaultValue: 0, field: 'view_order' },
    userEditable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'user_editable' },
    userEditPolicy: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'WHEN_EMPTY', field: 'user_edit_policy' },
    isBuiltin: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_builtin' },
    ...controlPlaneAuditAttributes(),
  });

export const getUserAttributeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserAttributeAttributes>> =>
  defineControlPlaneTableModel<Row<UserAttributeAttributes>>(sequelize, 'BaseUserAttribute', 'base_users_attributes', {
    id: idAttribute(),
    definitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'definition_id' },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    valueText: { type: DataTypes.TEXT, allowNull: true, field: 'value_text' },
    ...controlPlaneAuditAttributes(),
  });

export const getRoleAttributeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<RoleAttributeAttributes>> =>
  defineControlPlaneTableModel<Row<RoleAttributeAttributes>>(sequelize, 'BaseRoleAttribute', 'base_roles_attributes', {
    id: idAttribute(),
    definitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'definition_id' },
    roleName: { type: DataTypes.STRING(1000), allowNull: false, field: 'role_name' },
    valueText: { type: DataTypes.TEXT, allowNull: true, field: 'value_text' },
    ...controlPlaneAuditAttributes(),
  });
