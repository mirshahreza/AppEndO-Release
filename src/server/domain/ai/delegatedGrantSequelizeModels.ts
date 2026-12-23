import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #243 — what a user allowed a background agent run to do for them (`base_ai_delegated_grants`,
 * changes/0031). `grantKey` is the id the outside sees; `operations` is JSON.
 */
export type DelegatedGrantAttributes = {
  id: string;
  grantKey: string;
  ownerUserId: string;
  subjectKind: string;
  subjectId: string;
  title: string;
  agentKey: string | null;
  skillId: string | null;
  skillVersion: number | null;
  operations: string;
  maxRisk: string;
  createdVia: string;
  expiresAt: Date;
  renewalRemindedAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  revokedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getDelegatedGrantModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DelegatedGrantAttributes>> =>
  defineControlPlaneTableModel<Row<DelegatedGrantAttributes>>(sequelize, 'BaseAiDelegatedGrant', 'base_ai_delegated_grants', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    grantKey: { type: DataTypes.STRING(36), allowNull: false, field: 'grant_key' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    subjectKind: { type: DataTypes.STRING(32), allowNull: false, field: 'subject_kind' },
    subjectId: { type: DataTypes.STRING(128), allowNull: false, field: 'subject_id' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    agentKey: { type: DataTypes.STRING(200), allowNull: true, field: 'agent_key' },
    skillId: { type: DataTypes.STRING(200), allowNull: true, field: 'skill_id' },
    skillVersion: { type: DataTypes.INTEGER, allowNull: true, field: 'skill_version' },
    operations: { type: DataTypes.TEXT, allowNull: false },
    maxRisk: { type: DataTypes.STRING(16), allowNull: false, field: 'max_risk' },
    createdVia: { type: DataTypes.STRING(16), allowNull: false, field: 'created_via' },
    expiresAt: { type: DataTypes.DATE, allowNull: false, field: 'expires_at' },
    renewalRemindedAt: { type: DataTypes.DATE, allowNull: true, field: 'renewal_reminded_at' },
    lastUsedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_used_at' },
    revokedAt: { type: DataTypes.DATE, allowNull: true, field: 'revoked_at' },
    revokedByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'revoked_by_user_id' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });
