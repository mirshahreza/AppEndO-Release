import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { controlPlaneSequelizeSyncOptions, getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import {
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
} from '../../../shared/api/contracts/api-catalog/types';

/**
 * #321 — API catalog control-plane tables (specs/api-catalog/plan.md §6). Operations themselves are
 * not stored: they are declared in code. These hold the catalog switch, admin overrides and the
 * EndO call log (its own ledger: not record-scoped, so not base_record_events).
 */

type BigIntColumn = string | number | bigint;

export type ApiCatalogAttributes = {
  id: string;
  slug: string;
  titleKey: string;
  ownerKind: string;
  sourceKind: string;
  packageId: string | null;
  attached: boolean;
  accessControl: string | null;
  createdAt: Date | null;
  createdBy: BigIntColumn | null;
  updatedAt: Date | null;
  updatedBy: BigIntColumn | null;
};

export type ApiOperationOverrideAttributes = {
  operationId: string;
  disabled: boolean;
  risk: string | null;
  createdAt: Date | null;
  createdBy: BigIntColumn | null;
  updatedAt: Date | null;
  updatedBy: BigIntColumn | null;
};

export type ApiCallLogAttributes = {
  id: string;
  userId: BigIntColumn;
  chatSessionId: string | null;
  operationId: string;
  argsRedacted: string | null;
  approval: string;
  outcome: string;
  statusCode: number | null;
  durationMs: number | null;
  /** #243 — the delegated grant a background run called it under. */
  grantId: string | null;
  /** #203 — the outside program (inbound MCP) it ran for. */
  mcpClientId: string | null;
  createdAt: Date;
};

/** #582 — one claimed idempotency key: a change run once per (user, scope, key) until it expires. */
export type ApiIdempotencyKeyAttributes = {
  id: string;
  userId: BigIntColumn;
  /** Operation id, or `proxy:<connectionId>` for the outbound proxy. */
  scope: string;
  idemKey: string;
  argsHash: string;
  state: string;
  statusCode: number | null;
  responseJson: string | null;
  createdAt: Date;
  expiresAt: Date;
};

/** #582 — an admin call quota: each matching user may make at most maxCalls calls per window. */
export type ApiCallQuotaAttributes = {
  id: string;
  scopeKind: string;
  scopeValue: string;
  target: string;
  pattern: string;
  maxCalls: number;
  windowSeconds: number;
  enabled: boolean;
  createdAt: Date | null;
  createdBy: BigIntColumn | null;
  updatedAt: Date | null;
  updatedBy: BigIntColumn | null;
};

export type ApiConnectionActivityAttributes = {
  id: string;
  userId: BigIntColumn;
  connectionId: string;
  catalogId: string;
  familyId: string | null;
  environment: string | null;
  action: string;
  httpMethod: string | null;
  httpPath: string | null;
  statusCode: number | null;
  durationMs: number | null;
  outcome: string;
  createdAt: Date;
};

export type ApiHelpSearchGapAttributes = {
  id: string;
  userId: BigIntColumn;
  query: string;
  cultureId: string | null;
  createdAt: Date;
};

export type ApiCatalogConnectionAttributes = {
  id: string;
  catalogId: string;
  familyId: string | null;
  granteeKind: string;
  granteeId: string;
  environment: string;
  authKind: string;
  status: string;
  label: string | null;
  connectedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date | null;
  createdBy: BigIntColumn | null;
  updatedAt: Date | null;
  updatedBy: BigIntColumn | null;
};

export type ApiCatalogConnectionFamilyAttributes = {
  id: string;
  catalogId: string;
  slug: string;
  titleKey: string;
  authKind: string;
  baseUrl: string;
  configJson: string;
  enabled: boolean;
  createdAt: Date | null;
  createdBy: BigIntColumn | null;
  updatedAt: Date | null;
  updatedBy: BigIntColumn | null;
};

type ApiCatalogModel = Model<ApiCatalogAttributes, Partial<ApiCatalogAttributes>> & ApiCatalogAttributes;
type ApiOperationOverrideModel = Model<ApiOperationOverrideAttributes, Partial<ApiOperationOverrideAttributes>>
  & ApiOperationOverrideAttributes;
type ApiCallLogModel = Model<ApiCallLogAttributes, Partial<ApiCallLogAttributes>> & ApiCallLogAttributes;
type ApiIdempotencyKeyModel = Model<ApiIdempotencyKeyAttributes, Partial<ApiIdempotencyKeyAttributes>> & ApiIdempotencyKeyAttributes;
type ApiCallQuotaModel = Model<ApiCallQuotaAttributes, Partial<ApiCallQuotaAttributes>> & ApiCallQuotaAttributes;
type ApiConnectionActivityModel = Model<ApiConnectionActivityAttributes, Partial<ApiConnectionActivityAttributes>>
  & ApiConnectionActivityAttributes;
type ApiHelpSearchGapModel = Model<ApiHelpSearchGapAttributes, Partial<ApiHelpSearchGapAttributes>>
  & ApiHelpSearchGapAttributes;
type ApiCatalogConnectionModel = Model<ApiCatalogConnectionAttributes, Partial<ApiCatalogConnectionAttributes>>
  & ApiCatalogConnectionAttributes;
type ApiCatalogConnectionFamilyModel = Model<ApiCatalogConnectionFamilyAttributes, Partial<ApiCatalogConnectionFamilyAttributes>>
  & ApiCatalogConnectionFamilyAttributes;

type ApiCatalogModels = {
  catalogs: ModelStatic<ApiCatalogModel>;
  overrides: ModelStatic<ApiOperationOverrideModel>;
  callLog: ModelStatic<ApiCallLogModel>;
  idempotencyKeys: ModelStatic<ApiIdempotencyKeyModel>;
  callQuotas: ModelStatic<ApiCallQuotaModel>;
  connectionActivity: ModelStatic<ApiConnectionActivityModel>;
  helpSearchGaps: ModelStatic<ApiHelpSearchGapModel>;
  connections: ModelStatic<ApiCatalogConnectionModel>;
  connectionFamilies: ModelStatic<ApiCatalogConnectionFamilyModel>;
};

let cached: { sequelize: Sequelize; models: ApiCatalogModels } | null = null;

const auditColumns = {
  createdAt: { type: DataTypes.DATE, allowNull: true, field: 'created_at' },
  createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
  updatedAt: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
  updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
} as const;

export const getApiCatalogModels = (sequelize: Sequelize = getControlPlaneSequelize()): ApiCatalogModels => {
  if (cached && cached.sequelize === sequelize) return cached.models;

  const catalogs = sequelize.define<ApiCatalogModel>('BaseApiCatalog', {
    id: { type: DataTypes.STRING(64), primaryKey: true },
    slug: { type: DataTypes.STRING(64), allowNull: false },
    titleKey: { type: DataTypes.STRING(200), allowNull: false, field: 'title_key' },
    ownerKind: { type: DataTypes.STRING(16), allowNull: false, field: 'owner_kind' },
    sourceKind: { type: DataTypes.STRING(16), allowNull: false, field: 'source_kind' },
    packageId: { type: DataTypes.STRING(128), allowNull: true, field: 'package_id' },
    attached: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    accessControl: { type: DataTypes.TEXT, allowNull: true, field: 'access_control' },
    ...auditColumns,
  }, {
    tableName: 'base_api_catalogs',
    timestamps: false,
    indexes: [{ unique: true, name: 'uq_api_catalogs_slug', fields: ['slug'] }],
  });

  const overrides = sequelize.define<ApiOperationOverrideModel>('BaseApiOperationOverride', {
    operationId: { type: DataTypes.STRING(200), primaryKey: true, field: 'operation_id' },
    disabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    risk: { type: DataTypes.STRING(16), allowNull: true },
    ...auditColumns,
  }, {
    tableName: 'base_api_operation_overrides',
    timestamps: false,
  });

  const helpSearchGaps = sequelize.define<ApiHelpSearchGapModel>('BaseApiHelpSearchGap', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    query: { type: DataTypes.STRING(500), allowNull: false },
    cultureId: { type: DataTypes.STRING(32), allowNull: true, field: 'culture_id' },
    createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
  }, {
    tableName: 'base_api_help_search_gaps',
    timestamps: false,
    indexes: [
      { name: 'ix_api_help_search_gaps_created', fields: ['created_at'] },
      { name: 'ix_api_help_search_gaps_user_created', fields: ['user_id', 'created_at'] },
    ],
  });

  const connectionFamilies = sequelize.define<ApiCatalogConnectionFamilyModel>('BaseApiCatalogConnectionFamily', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    catalogId: { type: DataTypes.STRING(64), allowNull: false, field: 'catalog_id' },
    slug: { type: DataTypes.STRING(64), allowNull: false },
    titleKey: { type: DataTypes.STRING(200), allowNull: false, field: 'title_key' },
    authKind: { type: DataTypes.STRING(32), allowNull: false, field: 'auth_kind' },
    baseUrl: { type: DataTypes.STRING(500), allowNull: false, field: 'base_url' },
    configJson: { type: DataTypes.TEXT, allowNull: false, field: 'config_json' },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...auditColumns,
  }, {
    tableName: 'base_api_connection_families',
    timestamps: false,
    indexes: [
      {
        unique: true,
        name: 'uq_api_connection_families_catalog_slug',
        fields: ['catalog_id', 'slug'],
      },
      { name: 'ix_api_connection_families_catalog', fields: ['catalog_id'] },
    ],
  });

  const connections = sequelize.define<ApiCatalogConnectionModel>('BaseApiCatalogConnection', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    catalogId: { type: DataTypes.STRING(64), allowNull: false, field: 'catalog_id' },
    familyId: { type: DataTypes.STRING(36), allowNull: true, field: 'family_id' },
    granteeKind: { type: DataTypes.STRING(16), allowNull: false, field: 'grantee_kind' },
    granteeId: { type: DataTypes.STRING(128), allowNull: false, field: 'grantee_id' },
    environment: { type: DataTypes.STRING(16), allowNull: false },
    authKind: { type: DataTypes.STRING(32), allowNull: false, field: 'auth_kind' },
    status: { type: DataTypes.STRING(16), allowNull: false },
    label: { type: DataTypes.STRING(200), allowNull: true },
    connectedAt: { type: DataTypes.DATE, allowNull: true, field: 'connected_at' },
    expiresAt: { type: DataTypes.DATE, allowNull: true, field: 'expires_at' },
    ...auditColumns,
  }, {
    tableName: 'base_api_connections',
    timestamps: false,
    indexes: [
      {
        unique: true,
        name: 'uq_api_connections_family_grantee_env',
        fields: ['family_id', 'grantee_kind', 'grantee_id', 'environment'],
      },
      { name: 'ix_api_connections_grantee', fields: ['grantee_kind', 'grantee_id'] },
    ],
  });

  const connectionActivity = sequelize.define<ApiConnectionActivityModel>('BaseApiConnectionActivity', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    connectionId: { type: DataTypes.STRING(36), allowNull: false, field: 'connection_id' },
    catalogId: { type: DataTypes.STRING(64), allowNull: false, field: 'catalog_id' },
    familyId: { type: DataTypes.STRING(36), allowNull: true, field: 'family_id' },
    environment: { type: DataTypes.STRING(16), allowNull: true },
    action: { type: DataTypes.STRING(24), allowNull: false },
    httpMethod: { type: DataTypes.STRING(12), allowNull: true, field: 'http_method' },
    httpPath: { type: DataTypes.STRING(500), allowNull: true, field: 'http_path' },
    statusCode: { type: DataTypes.INTEGER, allowNull: true, field: 'status_code' },
    durationMs: { type: DataTypes.INTEGER, allowNull: true, field: 'duration_ms' },
    outcome: { type: DataTypes.STRING(16), allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
  }, {
    tableName: 'base_api_connection_activity',
    timestamps: false,
    indexes: [
      { name: 'ix_api_connection_activity_user_created', fields: ['user_id', 'created_at'] },
      { name: 'ix_api_connection_activity_connection_created', fields: ['connection_id', 'created_at'] },
    ],
  });

  const callLog = sequelize.define<ApiCallLogModel>('BaseApiCallLog', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    chatSessionId: { type: DataTypes.STRING(64), allowNull: true, field: 'chat_session_id' },
    operationId: { type: DataTypes.STRING(200), allowNull: false, field: 'operation_id' },
    argsRedacted: { type: DataTypes.TEXT, allowNull: true, field: 'args_redacted' },
    approval: { type: DataTypes.STRING(16), allowNull: false },
    outcome: { type: DataTypes.STRING(16), allowNull: false },
    statusCode: { type: DataTypes.INTEGER, allowNull: true, field: 'status_code' },
    durationMs: { type: DataTypes.INTEGER, allowNull: true, field: 'duration_ms' },
    createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
    grantId: { type: DataTypes.STRING(36), allowNull: true, field: 'grant_id' },
    mcpClientId: { type: DataTypes.STRING(36), allowNull: true, field: 'mcp_client_id' },
  }, {
    tableName: 'base_api_call_log',
    timestamps: false,
    indexes: [
      { name: 'ix_api_call_log_created', fields: ['created_at'] },
      { name: 'ix_api_call_log_user_created', fields: ['user_id', 'created_at'] },
      { name: 'ix_api_call_log_operation_created', fields: ['operation_id', 'created_at'] },
    ],
  });

  const idempotencyKeys = sequelize.define<ApiIdempotencyKeyModel>('BaseApiIdempotencyKey', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    scope: { type: DataTypes.STRING(200), allowNull: false },
    idemKey: { type: DataTypes.STRING(128), allowNull: false, field: 'idem_key' },
    argsHash: { type: DataTypes.STRING(64), allowNull: false, field: 'args_hash' },
    state: { type: DataTypes.STRING(16), allowNull: false },
    statusCode: { type: DataTypes.INTEGER, allowNull: true, field: 'status_code' },
    responseJson: { type: DataTypes.TEXT, allowNull: true, field: 'response_json' },
    createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
    expiresAt: { type: DataTypes.DATE, allowNull: false, field: 'expires_at' },
  }, {
    tableName: 'base_api_idempotency_keys',
    timestamps: false,
    indexes: [
      { unique: true, name: 'uq_api_idempotency_keys_user_scope_key', fields: ['user_id', 'scope', 'idem_key'] },
      { name: 'ix_api_idempotency_keys_expires', fields: ['expires_at'] },
    ],
  });

  const callQuotas = sequelize.define<ApiCallQuotaModel>('BaseApiCallQuota', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    scopeKind: { type: DataTypes.STRING(16), allowNull: false, field: 'scope_kind' },
    scopeValue: { type: DataTypes.STRING(128), allowNull: false, field: 'scope_value' },
    target: { type: DataTypes.STRING(16), allowNull: false },
    pattern: { type: DataTypes.STRING(200), allowNull: false },
    maxCalls: { type: DataTypes.INTEGER, allowNull: false, field: 'max_calls' },
    windowSeconds: { type: DataTypes.INTEGER, allowNull: false, field: 'window_seconds' },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...auditColumns,
  }, {
    tableName: 'base_api_call_quotas',
    timestamps: false,
  });

  const models = {
    catalogs,
    overrides,
    callLog,
    idempotencyKeys,
    callQuotas,
    connectionActivity,
    helpSearchGaps,
    connections,
    connectionFamilies,
  };
  cached = { sequelize, models };
  return models;
};

export const resetApiCatalogModelsForTests = (): void => {
  cached = null;
};

/** Creates the tables, the built-in catalog row and the product catalog rows (attached) when missing. */
export const ensureApiCatalogTables = async (sequelize: Sequelize = getControlPlaneSequelize()): Promise<void> => {
  const {
    catalogs,
    overrides,
    callLog,
    idempotencyKeys,
    callQuotas,
    connectionActivity,
    helpSearchGaps,
    connections,
    connectionFamilies,
  } = getApiCatalogModels(sequelize);
  const syncOptions = controlPlaneSequelizeSyncOptions(sequelize);
  await catalogs.sync(syncOptions);
  await overrides.sync(syncOptions);
  await callLog.sync(syncOptions);
  await idempotencyKeys.sync(syncOptions);
  await callQuotas.sync(syncOptions);
  await connectionActivity.sync(syncOptions);
  await helpSearchGaps.sync(syncOptions);
  await connections.sync(syncOptions);
  await connectionFamilies.sync(syncOptions);
  await catalogs.findOrCreate({
    where: { id: BUILT_IN_CATALOG_ID },
    defaults: {
      id: BUILT_IN_CATALOG_ID,
      slug: BUILT_IN_CATALOG_ID,
      titleKey: 'apiCatalog.catalogs.core.title',
      ownerKind: 'system',
      sourceKind: 'internal',
      packageId: null,
      attached: true,
      accessControl: null,
      createdAt: new Date(),
      createdBy: null,
      updatedAt: new Date(),
      updatedBy: null,
    },
  });
  // #321 wave 3 — product catalogs are attached by default; EndO sees one only while its package is
  // installed (loadCatalogStateFromStore), and an admin can still detach it.
  const productCatalogIds: string[] = [
    PKG_VERTICAL_PRIMARY_CATALOG_ID,
    // private-vertical-product-exclude:start
    PKG_VERTICAL_SECONDARY_CATALOG_ID,
    // private-vertical-product-exclude:end
  ];
  for (const productCatalogId of productCatalogIds) {
    await catalogs.findOrCreate({
      where: { id: productCatalogId },
      defaults: {
        id: productCatalogId,
        slug: productCatalogId,
        titleKey: `apiCatalog.catalogs.${productCatalogId}.title`,
        ownerKind: 'system',
        sourceKind: 'internal',
        packageId: productCatalogId,
        attached: true,
        accessControl: null,
        createdAt: new Date(),
        createdBy: null,
        updatedAt: new Date(),
        updatedBy: null,
      },
    });
  }
};
