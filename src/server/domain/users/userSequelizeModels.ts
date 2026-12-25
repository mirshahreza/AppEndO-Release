import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';
import { controlPlaneAuditAttributes, type ControlPlaneAuditColumns } from '../../db/controlPlaneAuditAttributes';

/**
 * Users, profiles, roles, identities, refresh tokens, OTP challenges and user notifications.
 * Listed in CONTROL_PLANE_TABLE_MODELS. BIGINT ids come back as strings on SQL Server and PostgreSQL.
 */

type Row<T extends object> = Model<T, Partial<T>> & T;

const idAttribute = () => ({ type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true });
const str = (allowNull: boolean, field?: string) => ({
  type: DataTypes.STRING(1000),
  allowNull,
  ...(field ? { field } : {}),
});
const date = (allowNull: boolean, field: string) => ({ type: DataTypes.DATE, allowNull, field });
const bigintCol = (allowNull: boolean, field: string) => ({ type: DataTypes.BIGINT, allowNull, field });

export type UserAttributes = ControlPlaneAuditColumns & {
  id: string;
  username: string;
  email: string | null;
  passwordHash: string;
  isBuiltin: boolean;
  locked: number;
  lockedAt: Date | null;
  lockedBy: string | null;
  unlockedAt: Date | null;
  unlockedBy: string | null;
  loginFailCount: number;
  loginFailLastAt: Date | null;
  lastLoginAt: Date | null;
  emailVerifiedAt: Date | null;
  mobile: string | null;
  mobileVerifiedAt: Date | null;
  mustChangePassword: boolean;
  /** #327 — raising it ends every access token issued before, on admin routes (`userTokenVersion.ts`). */
  tokenVersion: number;
};

export type UserProfileAttributes = ControlPlaneAuditColumns & {
  userId: string;
  firstname: string | null;
  lastname: string | null;
  fathername: string | null;
  grandfathername: string | null;
  phone: string | null;
  nickname: string | null;
  nationalCode: string | null;
  birthYear: string | null;
  birthMonth: string | null;
  birthDay: string | null;
  genderCode: string | null;
  personTypeCode: string | null;
  companyName: string | null;
  registrationNumber: string | null;
  website: string | null;
  profileImageBody: Buffer | null;
  profileImageBodyXs: Buffer | null;
  profileImageMime: string | null;
  profileImageSize: number | null;
};

export type RoleAttributes = ControlPlaneAuditColumns & {
  id: string;
  name: string;
  note: string | null;
};

export type UserRoleAttributes = {
  userId: string;
  roleName: string;
  createdBy: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export type UserIdentityAttributes = ControlPlaneAuditColumns & {
  id: string;
  userId: string;
  providerId: string;
  providerKind: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  profileJson: string | null;
  linkedAt: Date | null;
  lastLoginAt: Date | null;
};

export type AuthRefreshTokenAttributes = ControlPlaneAuditColumns & {
  id: string;
  tokenJti: string;
  userId: string;
  tokenHash: string;
  /** Epoch milliseconds, BIGINT. */
  expiresAt: string;
  revokedAt: Date | null;
  replacedByJti: string | null;
  userAgent: string | null;
  ipAddress: string | null;
};

export type OtpChallengeAttributes = {
  id: string;
  userId: string | null;
  purpose: string;
  channel: string;
  target: string;
  otpHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date | null;
  createdBy: string | null;
  /** Codes tried against this challenge, counted before the comparison. */
  attemptCount: number;
};

export type UserNotificationAttributes = {
  id: string;
  userId: string;
  title: string;
  body: string;
  severity: string;
  href: string | null;
  readAt: Date | null;
  seenAt: Date | null;
  source: string;
  metadataJson: string | null;
  createdAt: Date;
};

export type UserNotificationPreferenceAttributes = {
  id: string;
  userId: string;
  eventType: string;
  channel: string;
  digest: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type UserNotificationDigestItemAttributes = {
  id: string;
  userId: string;
  title: string;
  body: string;
  href: string | null;
  source: string;
  metadataJson: string | null;
  createdAt: Date;
  sentAt: Date | null;
};

export const getUserModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserAttributes>> =>
  defineControlPlaneTableModel<Row<UserAttributes>>(sequelize, 'BaseUser', 'base_users', {
    id: idAttribute(),
    username: str(false),
    email: str(true),
    passwordHash: str(false, 'password_hash'),
    isBuiltin: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_builtin' },
    locked: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    lockedAt: date(true, 'locked_at'),
    lockedBy: bigintCol(true, 'locked_by'),
    unlockedAt: date(true, 'unlocked_at'),
    unlockedBy: bigintCol(true, 'unlocked_by'),
    loginFailCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'login_fail_count' },
    loginFailLastAt: date(true, 'login_fail_last_at'),
    lastLoginAt: date(true, 'last_login_at'),
    emailVerifiedAt: date(true, 'email_verified_at'),
    mobile: str(true),
    mobileVerifiedAt: date(true, 'mobile_verified_at'),
    ...controlPlaneAuditAttributes(),
    mustChangePassword: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: 'must_change_password',
    },
    tokenVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'token_version' },
  });

export const getUserProfileModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserProfileAttributes>> =>
  defineControlPlaneTableModel<Row<UserProfileAttributes>>(sequelize, 'BaseUserProfile', 'base_user_profiles', {
    userId: { type: DataTypes.BIGINT, primaryKey: true, field: 'user_id' },
    firstname: str(true),
    lastname: str(true),
    fathername: str(true),
    grandfathername: str(true),
    phone: str(true),
    nickname: str(true),
    nationalCode: str(true, 'national_code'),
    birthYear: str(true, 'birth_year'),
    birthMonth: str(true, 'birth_month'),
    birthDay: str(true, 'birth_day'),
    genderCode: str(true, 'gender_code'),
    personTypeCode: str(true, 'person_type_code'),
    companyName: str(true, 'company_name'),
    registrationNumber: str(true, 'registration_number'),
    website: str(true, 'website'),
    profileImageBody: { type: DataTypes.BLOB, allowNull: true, field: 'profile_image_body' },
    profileImageBodyXs: { type: DataTypes.BLOB, allowNull: true, field: 'profile_image_body_xs' },
    profileImageMime: str(true, 'profile_image_mime'),
    profileImageSize: { type: DataTypes.INTEGER, allowNull: true, field: 'profile_image_size' },
    ...controlPlaneAuditAttributes(),
  });

export const getRoleModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<RoleAttributes>> =>
  defineControlPlaneTableModel<Row<RoleAttributes>>(sequelize, 'BaseRole', 'base_roles', {
    id: idAttribute(),
    name: str(false),
    note: { type: DataTypes.TEXT, allowNull: true },
    ...controlPlaneAuditAttributes(),
  });

export const getUserRoleModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserRoleAttributes>> =>
  defineControlPlaneTableModel<Row<UserRoleAttributes>>(sequelize, 'BaseUserRole', 'base_user_roles', {
    userId: { type: DataTypes.BIGINT, primaryKey: true, field: 'user_id' },
    roleName: { type: DataTypes.STRING(1000), primaryKey: true, field: 'role_name' },
    createdBy: bigintCol(true, 'created_by'),
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  });

export const getUserIdentityModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserIdentityAttributes>> =>
  defineControlPlaneTableModel<Row<UserIdentityAttributes>>(sequelize, 'BaseUserIdentity', 'base_user_identities', {
    id: idAttribute(),
    userId: bigintCol(false, 'user_id'),
    providerId: str(false, 'provider_id'),
    providerKind: str(false, 'provider_kind'),
    subject: str(false),
    email: str(true),
    emailVerified: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'email_verified' },
    profileJson: { type: DataTypes.TEXT, allowNull: true, field: 'profile_json' },
    linkedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'linked_at' },
    lastLoginAt: date(true, 'last_login_at'),
    ...controlPlaneAuditAttributes(),
  });

export const getAuthRefreshTokenModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AuthRefreshTokenAttributes>> =>
  defineControlPlaneTableModel<Row<AuthRefreshTokenAttributes>>(sequelize, 'BaseAuthRefreshToken', 'base_auth_refresh_tokens', {
    id: idAttribute(),
    tokenJti: str(false, 'token_jti'),
    userId: bigintCol(false, 'user_id'),
    tokenHash: str(false, 'token_hash'),
    expiresAt: bigintCol(false, 'expires_at'),
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: bigintCol(true, 'created_by'),
    revokedAt: date(true, 'revoked_at'),
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    updatedBy: bigintCol(true, 'updated_by'),
    replacedByJti: str(true, 'replaced_by_jti'),
    userAgent: { type: DataTypes.TEXT, allowNull: true, field: 'user_agent' },
    ipAddress: str(true, 'ip_address'),
  });

export const getOtpChallengeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<OtpChallengeAttributes>> =>
  defineControlPlaneTableModel<Row<OtpChallengeAttributes>>(sequelize, 'BaseOtpChallenge', 'base_otp_challenges', {
    id: idAttribute(),
    userId: bigintCol(true, 'user_id'),
    purpose: str(false),
    channel: str(false),
    target: str(false),
    otpHash: str(false, 'otp_hash'),
    expiresAt: date(false, 'expires_at'),
    usedAt: date(true, 'used_at'),
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: bigintCol(true, 'created_by'),
    attemptCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'attempt_count' },
  });

export const getUserNotificationModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserNotificationAttributes>> =>
  defineControlPlaneTableModel<Row<UserNotificationAttributes>>(sequelize, 'BaseUserNotification', 'base_user_notifications', {
    id: idAttribute(),
    userId: bigintCol(false, 'user_id'),
    title: str(false),
    body: { type: DataTypes.TEXT, allowNull: false },
    severity: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'info' },
    href: str(true),
    readAt: date(true, 'read_at'),
    seenAt: date(true, 'seen_at'),
    source: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'workflow' },
    metadataJson: { type: DataTypes.TEXT, allowNull: true, field: 'metadata_json' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  });

export const getUserNotificationPreferenceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserNotificationPreferenceAttributes>> =>
  defineControlPlaneTableModel<Row<UserNotificationPreferenceAttributes>>(
    sequelize,
    'UserNotificationPreference',
    'base_user_notification_preferences',
    {
      id: idAttribute(),
      userId: bigintCol(false, 'user_id'),
      eventType: str(false, 'event_type'),
      channel: str(false),
      digest: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export const getUserNotificationDigestItemModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<UserNotificationDigestItemAttributes>> =>
  defineControlPlaneTableModel<Row<UserNotificationDigestItemAttributes>>(
    sequelize,
    'UserNotificationDigestItem',
    'base_user_notification_digest_items',
    {
      id: idAttribute(),
      userId: bigintCol(false, 'user_id'),
      title: str(false),
      body: { type: DataTypes.TEXT, allowNull: false },
      href: str(true),
      source: str(false),
      metadataJson: { type: DataTypes.TEXT, allowNull: true, field: 'metadata_json' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      sentAt: date(true, 'sent_at'),
    },
  );
