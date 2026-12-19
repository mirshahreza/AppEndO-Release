/**
 * Canonical map: who owns which database objects and how operators upgrade them.
 * Machine index — prose: docs/standards/data-model.md (Schema ownership).
 */

export const CONTROL_PLANE_SCHEMA_LAYER_IDS = {
  controlPlaneModels: 'control-plane-models',
  sequelizeFeatureExtensions: 'sequelize-feature-extensions',
  verticalPackageCoreDdl: 'vertical-package-core-ddl',
  verticalPackageSatelliteDdl: 'vertical-package-satellite-ddl',
  verticalPackageDbObjects: 'vertical-package-db-objects',
  edgePackageModels: 'edge-package-models',
} as const;

type ControlPlaneSchemaLayerId =
  (typeof CONTROL_PLANE_SCHEMA_LAYER_IDS)[keyof typeof CONTROL_PLANE_SCHEMA_LAYER_IDS];

type ControlPlaneSchemaLayer = {
  id: ControlPlaneSchemaLayerId;
  /** Human-readable owner for operators and agents. */
  title: string;
  /** Primary source file or directory (repo-relative). */
  source: string;
  /** Supported operator upgrade command (npm script). */
  upgradeCommand: string;
  /** Boot may still run idempotent ensures; CLI upgrade is canonical. */
  notes?: string;
};

export const CONTROL_PLANE_SCHEMA_OWNERSHIP_LAYERS: readonly ControlPlaneSchemaLayer[] = [
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.controlPlaneModels,
    title: 'Control-plane models (base_* in CONTROL_PLANE_TABLE_MODELS)',
    source: 'src/server/db/controlPlaneTableModels.ts',
    upgradeCommand: 'numbered changes/*.sql (run by deploy)',
    notes: 'Init creates a missing table from its model; a fresh SQL Server database gets every table from changes/baseline/0000_baseline.sql.',
  },
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.sequelizeFeatureExtensions,
    title: 'Sequelize feature extensions (base_* outside the model registry)',
    source: 'src/server/db/ensureControlPlaneFeatureTables.ts',
    upgradeCommand: 'npm run schema:install-extensions',
    notes: 'Version marker: CONTROL_PLANE_SEQUELIZE_FEATURE_SCHEMA_VERSION in controlPlaneBootMarkers.ts. Table names: CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES.',
  },
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageCoreDdl,
    title: 'private-vertical core tables (vertical_product_schema.sqlserver.sql)',
    source: 'scripts/vertical-phase1/db/install/vertical_product_schema.sqlserver.sql',
    upgradeCommand: 'npm run schema:install-extensions:vertical',
    notes: 'Also: npm run vertical:phase1 for full phase-1 (seed + edge models).',
  },
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageSatelliteDdl,
    title: 'private-vertical satellite DDL patches',
    source: 'scripts/vertical-phase1/db/install/*.sql + inline ensureVertical*Schema.ts',
    upgradeCommand: 'npm run schema:install-extensions:vertical',
  },
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageDbObjects,
    title: 'private-vertical procedures / views / functions',
    source: 'scripts/vertical-phase1/db/install/vertical_db_*.sqlserver.sql',
    upgradeCommand: 'npm run vertical:db-objects',
    notes: 'Ordered list: ensureVerticalDbObjects SQL_INSTALL_ORDER.',
  },
  {
    id: CONTROL_PLANE_SCHEMA_LAYER_IDS.edgePackageModels,
    title: 'Edge / package tables (designer data sources)',
    source: 'workspace/edge-models + package install SQL',
    upgradeCommand: 'Package-specific install / Data Studio deploy',
    notes: 'Not created by control-plane init.',
  },
] as const;

/** Table name prefixes owned by packages, never by the control plane. */
export const CONTROL_PLANE_PACKAGE_TABLE_PREFIXES = [
  'vertical_',
  'zz_',
] as const;

/**
 * Control-plane tables that feature code creates (`ensure*Tables`, raw SQL), outside
 * CONTROL_PLANE_TABLE_MODELS. Do not list a table that is in the model registry (for example base_logs_app).
 */
export const CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES = [
  'base_api_call_log',
  'base_api_call_quotas',
  'base_api_catalogs',
  'base_api_connection_activity',
  'base_api_help_search_gaps',
  'base_api_idempotency_keys',
  'base_api_connection_families',
  'base_api_connections',
  'base_api_operation_overrides',
  'base_app_feedback',
  'base_app_feedback_attachments',
  'base_app_feedback_messages',
  'base_app_feedback_read_cursors',
  'base_app_feedback_votes',
  'base_component_usage_summary',
  'base_control_plane_boot_markers',
  'base_credential_vault_secrets',
  'base_dashboard_page_access',
  'base_dashboard_snapshots',
  'base_dashboard_widget_comments',
  'base_data_sources',
  'base_direct_message_attachments',
  'base_direct_message_messages',
  'base_direct_message_participant_state',
  'base_direct_message_threads',
  'base_file_manager_storage_roots',
  'base_endo_proposal_outcomes',
  'base_vertical_business_rule_docs',
  'base_info_culture_text',
  'base_info_title_path',
  'base_personal_inbox_archived_items',
  'base_personal_inbox_correspondence',
  'base_personal_inbox_item_folder_tags',
  'base_personal_inbox_item_seen',
  'base_personal_inbox_projection_items',
  'base_personal_inbox_projection_meta',
  'base_personal_inbox_user_folders',
  'base_product_ideas',
  'base_record_event_holds',
  'base_record_events',
  'base_user_message_dispatches',
  'base_workbooks',
] as const;
