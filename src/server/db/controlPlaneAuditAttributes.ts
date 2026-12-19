import { DataTypes } from 'sequelize';

/** `created_at` / `created_by` / `updated_at` / `updated_by` as defined on most control-plane tables. */
export type ControlPlaneAuditColumns = {
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export const controlPlaneAuditAttributes = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
  updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
  updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
});
