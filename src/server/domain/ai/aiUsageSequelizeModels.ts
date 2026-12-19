import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #31 decision 28 — one model call in the usage ledger (`base_ai_usage`, changes/0021). `roles` is
 * the user's roles at the time, comma-wrapped (`,ADMIN,DEVELOPER,`); `costMicros` was computed at
 * write time from the model's price.
 */
export type AiUsageAttributes = {
  id: string;
  occurredAt: Date;
  userId: string | null;
  roles: string | null;
  modelId: string;
  provider: string;
  kind: string;
  runKey: string | null;
  chatSessionId: string | null;
  audience: string | null;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costMicros: string | number;
  currency: string;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getAiUsageModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AiUsageAttributes>> =>
  defineControlPlaneTableModel<Row<AiUsageAttributes>>(sequelize, 'BaseAiUsage', 'base_ai_usage', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'occurred_at' },
    userId: { type: DataTypes.BIGINT, allowNull: true, field: 'user_id' },
    roles: { type: DataTypes.STRING(512), allowNull: true },
    modelId: { type: DataTypes.STRING(128), allowNull: false, field: 'model_id' },
    provider: { type: DataTypes.STRING(32), allowNull: false },
    kind: { type: DataTypes.STRING(64), allowNull: false },
    runKey: { type: DataTypes.STRING(64), allowNull: true, field: 'run_key' },
    chatSessionId: { type: DataTypes.BIGINT, allowNull: true, field: 'chat_session_id' },
    audience: { type: DataTypes.STRING(16), allowNull: true },
    inputTokens: { type: DataTypes.INTEGER, allowNull: false, field: 'input_tokens' },
    outputTokens: { type: DataTypes.INTEGER, allowNull: false, field: 'output_tokens' },
    cachedInputTokens: { type: DataTypes.INTEGER, allowNull: false, field: 'cached_input_tokens' },
    costMicros: { type: DataTypes.BIGINT, allowNull: false, field: 'cost_micros' },
    currency: { type: DataTypes.STRING(3), allowNull: false },
  });
