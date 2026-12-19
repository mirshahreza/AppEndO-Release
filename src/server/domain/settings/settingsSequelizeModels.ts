import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel, updateOrCreateRow } from '../../db/controlPlaneTableModel';

/**
 * `base_settings_sections` and `base_settings_profile_fields`. Listed in CONTROL_PLANE_TABLE_MODELS.
 */

type AuditColumns = {
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export type SettingsSectionAttributes = AuditColumns & {
  sectionKey: string;
  value: string;
};

export type SettingsProfileFieldAttributes = AuditColumns & {
  profileField: string;
  contextKey: string;
  labelEn: string | null;
  isActive: boolean;
  userEditPolicy: string;
  visibility: string;
  /** DECIMAL: SQL Server and PostgreSQL return it as a string. */
  viewOrder: number | string;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

const auditAttributes = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
  updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
  updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
});

export const getSettingsSectionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SettingsSectionAttributes>> =>
  defineControlPlaneTableModel<Row<SettingsSectionAttributes>>(sequelize, 'BaseSettingsSection', 'base_settings_sections', {
    sectionKey: { type: DataTypes.STRING(1000), primaryKey: true, field: 'section_key' },
    value: { type: DataTypes.TEXT, allowNull: false, defaultValue: '{}' },
    ...auditAttributes(),
  });

export const getSettingsProfileFieldModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<SettingsProfileFieldAttributes>> =>
  defineControlPlaneTableModel<Row<SettingsProfileFieldAttributes>>(
    sequelize,
    'BaseSettingsProfileField',
    'base_settings_profile_fields',
    {
      profileField: { type: DataTypes.STRING(1000), primaryKey: true, field: 'profile_field' },
      contextKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'context_key' },
      labelEn: { type: DataTypes.STRING(1000), allowNull: true, field: 'label_en' },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_active' },
      userEditPolicy: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'WHEN_EMPTY', field: 'user_edit_policy' },
      visibility: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'BOTH' },
      viewOrder: { type: DataTypes.DECIMAL, allowNull: false, defaultValue: 0, field: 'view_order' },
      ...auditAttributes(),
    },
  );

/** Insert or update one settings section; `value` is the JSON text. */
export const upsertSettingsSectionValue = async (
  sectionKey: string,
  value: string,
  actorId: number | null,
): Promise<void> => {
  const actor = actorId !== null ? String(actorId) : null;
  await updateOrCreateRow(
    getSettingsSectionModel(),
    { sectionKey },
    { value, createdBy: actor, updatedBy: actor },
    { value, updatedBy: actor, updatedAt: new Date() },
  );
};
