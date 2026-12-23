import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #203 — emergency stops that hold now (`base_ai_agent_stops`, changes/0036). Lifting a stop
 * deletes its row; who stopped and lifted what stays in the record events.
 */
export type AgentStopAttributes = {
  id: string;
  scope: string;
  /** Package id or user id; empty for `all`. */
  targetKey: string;
  reason: string | null;
  createdByUserId: string | null;
  createdAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getAgentStopModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AgentStopAttributes>> =>
  defineControlPlaneTableModel<Row<AgentStopAttributes>>(sequelize, 'BaseAiAgentStop', 'base_ai_agent_stops', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    scope: { type: DataTypes.STRING(16), allowNull: false },
    targetKey: { type: DataTypes.STRING(200), allowNull: false, field: 'target_key' },
    reason: { type: DataTypes.STRING(500), allowNull: true },
    createdByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by_user_id' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  });
