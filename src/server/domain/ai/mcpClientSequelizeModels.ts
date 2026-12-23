import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #203 — the key of one outside program that connects over MCP, and the user it acts as
 * (`base_ai_mcp_clients`, changes/0037). `clientKey` is the id the outside sees, not the secret:
 * of the secret only `keyHash` and its last characters (`keyHint`) are kept.
 */
export type McpClientAttributes = {
  id: string;
  clientKey: string;
  ownerUserId: string;
  name: string;
  keyHash: string;
  keyHint: string;
  access: string;
  expiresAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  revokedByUserId: string | null;
  createdAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getMcpClientModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<McpClientAttributes>> =>
  defineControlPlaneTableModel<Row<McpClientAttributes>>(sequelize, 'BaseAiMcpClient', 'base_ai_mcp_clients', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    clientKey: { type: DataTypes.STRING(36), allowNull: false, field: 'client_key' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    name: { type: DataTypes.STRING(100), allowNull: false },
    keyHash: { type: DataTypes.STRING(64), allowNull: false, field: 'key_hash' },
    keyHint: { type: DataTypes.STRING(8), allowNull: false, field: 'key_hint' },
    access: { type: DataTypes.STRING(16), allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false, field: 'expires_at' },
    lastUsedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_used_at' },
    revokedAt: { type: DataTypes.DATE, allowNull: true, field: 'revoked_at' },
    revokedByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'revoked_by_user_id' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  });
