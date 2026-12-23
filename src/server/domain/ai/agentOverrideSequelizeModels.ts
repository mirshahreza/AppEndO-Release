import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #242 — what an admin changed about one agent or skill (`base_ai_agent_overrides`, changes/0030).
 * `limits` is JSON. A target with no row runs as its definition says.
 */
export type AgentOverrideAttributes = {
  id: string;
  targetKind: string;
  targetKey: string;
  enabled: boolean;
  modelId: string | null;
  autonomyMax: string | null;
  extraInstructions: string | null;
  limits: string | null;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getAgentOverrideModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AgentOverrideAttributes>> =>
  defineControlPlaneTableModel<Row<AgentOverrideAttributes>>(sequelize, 'BaseAiAgentOverride', 'base_ai_agent_overrides', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    targetKind: { type: DataTypes.STRING(16), allowNull: false, field: 'target_kind' },
    targetKey: { type: DataTypes.STRING(200), allowNull: false, field: 'target_key' },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    modelId: { type: DataTypes.STRING(128), allowNull: true, field: 'model_id' },
    autonomyMax: { type: DataTypes.STRING(16), allowNull: true, field: 'autonomy_max' },
    extraInstructions: { type: DataTypes.TEXT, allowNull: true, field: 'extra_instructions' },
    limits: { type: DataTypes.TEXT, allowNull: true },
    updatedByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by_user_id' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });
