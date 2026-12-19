import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #31 decision 22 — one item of a user's assistant memory (`base_ai_user_memories`): a short fact
 * or preference the user asked the assistant to remember. `source` says who wrote it: `assistant`
 * (the `remember_for_me` tool, asked in chat) or `user` (added in My assistant memory).
 */
export type UserMemoryAttributes = {
  id: string;
  userId: string;
  text: string;
  source: string;
  createdAt: Date;
  updatedAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getUserMemoryModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserMemoryAttributes>> =>
  defineControlPlaneTableModel<Row<UserMemoryAttributes>>(sequelize, 'BaseAiUserMemory', 'base_ai_user_memories', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    text: { type: DataTypes.STRING(500), allowNull: false },
    source: { type: DataTypes.STRING(16), allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });
