import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

type Row<T extends object> = Model<T, Partial<T>> & T;

/** #327 — failed sign-ins and sent codes per bucket (`base_auth_throttles`). `bucketKey` is an HMAC. */
export type AuthThrottleAttributes = {
  id: string;
  bucketKind: string;
  bucketKey: string;
  failCount: number;
  windowStartedAt: Date;
  lastFailedAt: Date;
  blockedUntil: Date | null;
  expiresAt: Date;
};

export const getAuthThrottleModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AuthThrottleAttributes>> =>
  defineControlPlaneTableModel<Row<AuthThrottleAttributes>>(sequelize, 'BaseAuthThrottle', 'base_auth_throttles', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    bucketKind: { type: DataTypes.STRING(16), allowNull: false, field: 'bucket_kind' },
    bucketKey: { type: DataTypes.STRING(64), allowNull: false, field: 'bucket_key' },
    failCount: { type: DataTypes.INTEGER, allowNull: false, field: 'fail_count' },
    windowStartedAt: { type: DataTypes.DATE, allowNull: false, field: 'window_started_at' },
    lastFailedAt: { type: DataTypes.DATE, allowNull: false, field: 'last_failed_at' },
    blockedUntil: { type: DataTypes.DATE, allowNull: true, field: 'blocked_until' },
    expiresAt: { type: DataTypes.DATE, allowNull: false, field: 'expires_at' },
  });

/** #327 — the authenticator app of one user. `secretRef` is the owner id of its secret in the credential vault. */
export type UserTotpAttributes = {
  id: string;
  userId: string;
  secretRef: string;
  confirmedAt: Date | null;
  /** The last accepted 30-second step, so one code works once. */
  lastUsedStep: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export const getUserTotpModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserTotpAttributes>> =>
  defineControlPlaneTableModel<Row<UserTotpAttributes>>(sequelize, 'BaseUserTotp', 'base_user_totp', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    secretRef: { type: DataTypes.STRING(128), allowNull: false, field: 'secret_ref' },
    confirmedAt: { type: DataTypes.DATE, allowNull: true, field: 'confirmed_at' },
    lastUsedStep: { type: DataTypes.BIGINT, allowNull: true, field: 'last_used_step' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });

/** #327 — one-time recovery codes of a user; only the hash is kept. */
export type UserRecoveryCodeAttributes = {
  id: string;
  userId: string;
  codeHash: string;
  usedAt: Date | null;
  createdAt: Date;
};

export const getUserRecoveryCodeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserRecoveryCodeAttributes>> =>
  defineControlPlaneTableModel<Row<UserRecoveryCodeAttributes>>(sequelize, 'BaseUserRecoveryCode', 'base_user_recovery_codes', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    codeHash: { type: DataTypes.STRING(64), allowNull: false, field: 'code_hash' },
    usedAt: { type: DataTypes.DATE, allowNull: true, field: 'used_at' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  });
