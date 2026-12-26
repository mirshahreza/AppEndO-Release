/**
 * Unique keys, indexes and foreign keys of the control-plane tables that `CONTROL_PLANE_TABLE_MODELS`
 * creates. Names follow the ones SQL Server already has (see `changes/baseline/0000_baseline.sql`).
 *
 * `ensureControlPlaneOwnedTables` creates a missing table with these indexes, then adds its foreign
 * keys. An existing table is never altered here: schema changes go through `changes/*.sql`.
 */

export type ControlPlaneReferentialAction = 'CASCADE' | 'SET NULL' | 'NO ACTION' | 'RESTRICT';

export type ControlPlaneIndex = {
  name: string;
  columns: readonly string[];
  unique: boolean;
  /**
   * Only rows with a value in this column are in the index (`changes/*.sql` uses the same filter). SQL Server needs it on
   * a unique index, because it treats NULLs as equal; the other databases never compare NULLs, so they get a plain index.
   */
  whereNotNull?: string;
};

export type ControlPlaneForeignKey = {
  name: string;
  columns: readonly string[];
  table: string;
  referencedColumns: readonly string[];
  onDelete: ControlPlaneReferentialAction;
  onUpdate: ControlPlaneReferentialAction;
};

export type ControlPlaneTableConstraints = {
  indexes: readonly ControlPlaneIndex[];
  foreignKeys: readonly ControlPlaneForeignKey[];
};

export const CONTROL_PLANE_TABLE_CONSTRAINTS: Readonly<Record<string, ControlPlaneTableConstraints>> = {
  base_ai_agent_apply_snapshots: {
    indexes: [
      { name: 'idx_ai_agent_apply_snapshots_session', columns: ['session_id', 'applied_at DESC'], unique: false },
      { name: 'idx_ai_agent_apply_snapshots_user', columns: ['user_id', 'applied_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_agent_apply_snapshots_session_id_fkey',
        columns: ['session_id'],
        table: 'base_ai_chat_sessions',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_ai_agent_apply_snapshots_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_agent_overrides: {
    indexes: [
      { name: 'uq_ai_agent_overrides_target', columns: ['target_kind', 'target_key'], unique: true },
    ],
    foreignKeys: [],
  },
  base_ai_agent_stops: {
    indexes: [
      { name: 'uq_ai_agent_stops_target', columns: ['scope', 'target_key'], unique: true },
    ],
    foreignKeys: [],
  },
  base_ai_agent_runs: {
    indexes: [
      { name: 'uq_ai_agent_runs_run_key', columns: ['run_key'], unique: true },
      { name: 'idx_ai_agent_runs_session_started', columns: ['chat_session_id', 'started_at DESC'], unique: false },
      { name: 'idx_ai_agent_runs_user_started', columns: ['user_id', 'started_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_agent_runs_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_files: {
    indexes: [
      { name: 'uq_files_file_key', columns: ['file_key'], unique: true },
      { name: 'idx_files_owner_created', columns: ['owner_user_id', 'created_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_files_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_agent_traces: {
    indexes: [
      { name: 'idx_ai_agent_traces_session', columns: ['session_id', 'iteration'], unique: false },
      { name: 'idx_ai_agent_traces_user_created', columns: ['user_id', 'created_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_agent_traces_session_id_fkey',
        columns: ['session_id'],
        table: 'base_ai_chat_sessions',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_ai_agent_traces_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_chat_sessions: {
    indexes: [
      { name: 'idx_ai_chat_sessions_user_updated', columns: ['user_id', 'updated_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_chat_sessions_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_ai_usage: {
    indexes: [
      { name: 'idx_ai_usage_occurred', columns: ['occurred_at'], unique: false },
      { name: 'idx_ai_usage_user_occurred', columns: ['user_id', 'occurred_at'], unique: false },
      { name: 'idx_ai_usage_run_key', columns: ['run_key'], unique: false },
    ],
    foreignKeys: [],
  },
  base_ai_delegated_grants: {
    indexes: [
      { name: 'uq_ai_delegated_grants_grant_key', columns: ['grant_key'], unique: true },
      { name: 'idx_ai_delegated_grants_owner_created', columns: ['owner_user_id', 'created_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_delegated_grants_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_mcp_clients: {
    indexes: [
      { name: 'uq_ai_mcp_clients_client_key', columns: ['client_key'], unique: true },
      { name: 'uq_ai_mcp_clients_key_hash', columns: ['key_hash'], unique: true },
      { name: 'idx_ai_mcp_clients_owner_created', columns: ['owner_user_id', 'created_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_mcp_clients_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_scheduled_actions: {
    indexes: [
      { name: 'uq_ai_scheduled_actions_action_key', columns: ['action_key'], unique: true },
      { name: 'idx_ai_scheduled_actions_owner_created', columns: ['owner_user_id', 'created_at DESC'], unique: false },
      { name: 'idx_ai_scheduled_actions_status_next', columns: ['status', 'next_run_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_scheduled_actions_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_scheduled_runs: {
    indexes: [
      { name: 'uq_ai_scheduled_runs_run_key', columns: ['run_key'], unique: true },
      { name: 'uq_ai_scheduled_runs_action_slot', columns: ['action_id', 'slot_key'], unique: true },
      { name: 'idx_ai_scheduled_runs_status_not_before', columns: ['status', 'not_before'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_scheduled_runs_action_id_fkey',
        columns: ['action_id'],
        table: 'base_ai_scheduled_actions',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_workflow_steps: {
    indexes: [
      { name: 'uq_ai_workflow_steps_step_key', columns: ['step_key'], unique: true },
      { name: 'uq_ai_workflow_steps_invocation', columns: ['invocation_id'], unique: true },
      { name: 'idx_ai_workflow_steps_owner_status', columns: ['owner_user_id', 'status'], unique: false },
      { name: 'idx_ai_workflow_steps_status_not_before', columns: ['status', 'not_before'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_workflow_steps_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_documents: {
    indexes: [
      { name: 'uq_documents_document_key', columns: ['document_key'], unique: true },
      { name: 'idx_documents_scope_owner', columns: ['scope', 'owner_user_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_documents_owner_user_id_fkey',
        columns: ['owner_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_ai_user_memories: {
    indexes: [
      { name: 'idx_ai_user_memories_user_updated', columns: ['user_id', 'updated_at DESC'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_ai_user_memories_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_auth_refresh_tokens: {
    indexes: [
      { name: 'base_auth_refresh_tokens_token_jti_key', columns: ['token_jti'], unique: true },
      { name: 'base_auth_refresh_tokens_token_hash_key', columns: ['token_hash'], unique: true },
      { name: 'idx_base_auth_refresh_tokens_user_id', columns: ['user_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_auth_refresh_tokens_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_auth_throttles: {
    indexes: [
      { name: 'uq_auth_throttles_bucket', columns: ['bucket_kind', 'bucket_key'], unique: true },
      { name: 'idx_auth_throttles_expires_at', columns: ['expires_at'], unique: false },
    ],
    foreignKeys: [],
  },
  base_user_totp: {
    indexes: [
      { name: 'uq_user_totp_user_id', columns: ['user_id'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_user_totp_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_user_recovery_codes: {
    indexes: [
      { name: 'uq_user_recovery_codes_user_code', columns: ['user_id', 'code_hash'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_user_recovery_codes_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_contact_messages: {
    indexes: [
      { name: 'idx_contact_messages_created_at', columns: ['created_at DESC'], unique: false },
      { name: 'idx_contact_messages_topic', columns: ['topic_code'], unique: false },
      { name: 'idx_contact_messages_created_by', columns: ['created_by'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_contact_messages_topic_code_fkey',
        columns: ['topic_code'],
        table: 'base_info',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_contact_messages_created_by_fkey',
        columns: ['created_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_db_enrichment_items: {
    indexes: [
      { name: 'uq_db_enrichment_items_key', columns: ['data_source_id', 'item_kind', 'object_type', 'object_name', 'item_name'], unique: true },
      { name: 'idx_db_enrichment_items_object', columns: ['data_source_id', 'object_type', 'object_name'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_db_enrichment_items_updated_by_fkey',
        columns: ['updated_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_db_enrichment_domains: {
    indexes: [
      { name: 'uq_db_enrichment_domains_key', columns: ['data_source_id', 'domain_key'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_db_enrichment_domains_updated_by_fkey',
        columns: ['updated_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_db_enrichment_embeddings: {
    indexes: [
      { name: 'uq_db_enrichment_embeddings_doc', columns: ['data_source_id', 'model_id', 'doc_hash'], unique: true },
    ],
    foreignKeys: [],
  },
  base_db_enrichment_query_patterns: {
    indexes: [
      { name: 'uq_db_enrichment_query_patterns_hash', columns: ['data_source_id', 'query_hash'], unique: true },
    ],
    foreignKeys: [],
  },
  base_db_enrichment_query_suggestions: {
    indexes: [
      { name: 'uq_db_enrichment_query_suggestions_hash', columns: ['data_source_id', 'query_hash'], unique: true },
    ],
    foreignKeys: [],
  },
  base_db_enrichment_translations: {
    indexes: [
      { name: 'uq_db_enrichment_translations_text', columns: ['language', 'source_hash'], unique: true },
    ],
    foreignKeys: [],
  },
  base_db_enrichment_terms: {
    indexes: [
      { name: 'uq_db_enrichment_terms_key', columns: ['data_source_id', 'term_key'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_db_enrichment_terms_updated_by_fkey',
        columns: ['updated_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_db_enrichment_questions: {
    indexes: [
      { name: 'idx_db_enrichment_questions_source_status', columns: ['data_source_id', 'status', 'created_at DESC'], unique: false },
      { name: 'idx_db_enrichment_questions_run', columns: ['run_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_db_enrichment_questions_run_id_fkey',
        columns: ['run_id'],
        table: 'base_db_enrichment_runs',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_db_enrichment_runs: {
    indexes: [
      { name: 'idx_db_enrichment_runs_source_created', columns: ['data_source_id', 'created_at DESC'], unique: false },
      { name: 'idx_db_enrichment_runs_status', columns: ['status'], unique: false },
    ],
    foreignKeys: [],
  },
  base_db_enrichment_settings: {
    indexes: [
      { name: 'uq_db_enrichment_settings_source', columns: ['data_source_id'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_db_enrichment_settings_updated_by_fkey',
        columns: ['updated_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_info: {
    indexes: [
      { name: 'idx_base_info_parent_id', columns: ['parent_id'], unique: false },
      { name: 'idx_base_info_is_active', columns: ['is_active'], unique: false },
      { name: 'idx_base_info_parent_order', columns: ['parent_id', 'view_order', 'id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_info_parent_id_fkey',
        columns: ['parent_id'],
        table: 'base_info',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_jobs: {
    indexes: [
      { name: 'idx_jobs_status_created', columns: ['status', 'created_at DESC'], unique: false },
      { name: 'idx_jobs_created_at', columns: ['created_at DESC'], unique: false },
      { name: 'idx_jobs_scheduled_task', columns: ['scheduled_task_id', 'id'], unique: false },
      { name: 'idx_jobs_type_started', columns: ['job_type', 'started_at'], unique: false },
      { name: 'uq_jobs_scheduled_task_slot', columns: ['scheduled_task_id', 'cron_slot'], unique: true, whereNotNull: 'cron_slot' },
    ],
    foreignKeys: [],
  },
  base_logs_app: {
    indexes: [
      { name: 'idx_app_logs_created_at', columns: ['created_at DESC'], unique: false },
      { name: 'idx_app_logs_level', columns: ['level'], unique: false },
      { name: 'idx_app_logs_context', columns: ['context'], unique: false },
      { name: 'idx_app_logs_actor', columns: ['actor'], unique: false },
    ],
    foreignKeys: [],
  },
  base_logs_auth_audit: {
    indexes: [
      { name: 'idx_base_logs_auth_audit_created_at', columns: ['created_at'], unique: false },
      { name: 'idx_base_logs_auth_audit_user_created', columns: ['user_id', 'created_at'], unique: false },
      { name: 'idx_base_logs_auth_audit_event_created', columns: ['event_type', 'created_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_logs_auth_audit_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_otp_challenges: {
    indexes: [
      { name: 'idx_otp_challenges_user_id', columns: ['user_id'], unique: false },
      { name: 'idx_otp_challenges_expires_at', columns: ['expires_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_otp_challenges_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_role_mcp_grants: {
    indexes: [
      { name: 'base_role_mcp_grants_role_name_resource_kind_resource_id_key', columns: ['role_name', 'resource_kind', 'resource_id'], unique: true },
      { name: 'idx_role_mcp_grants_role', columns: ['role_name'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_role_mcp_grants_role_name_fkey',
        columns: ['role_name'],
        table: 'base_roles',
        referencedColumns: ['name'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_roles: {
    indexes: [
      { name: 'base_roles_name_key', columns: ['name'], unique: true },
    ],
    foreignKeys: [],
  },
  base_roles_attributes: {
    indexes: [
      { name: 'uq_role_attributes_definition_role', columns: ['definition_id', 'role_name'], unique: true },
      { name: 'idx_role_attributes_role', columns: ['role_name', 'definition_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_roles_attributes_definition_id_fkey',
        columns: ['definition_id'],
        table: 'base_settings_attributes',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_roles_attributes_role_name_fkey',
        columns: ['role_name'],
        table: 'base_roles',
        referencedColumns: ['name'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_sample_mock_comments: {
    indexes: [
      { name: 'idx_base_sample_mock_comments_record', columns: ['record_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_sample_mock_comments_record_id_fkey',
        columns: ['record_id'],
        table: 'base_sample_mock_records',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_sample_mock_comments_author_id_fkey',
        columns: ['author_id'],
        table: 'base_sample_mock_people',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_sample_mock_details: {
    indexes: [
      { name: 'base_sample_mock_details_record_id_key', columns: ['record_id'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_sample_mock_details_record_id_fkey',
        columns: ['record_id'],
        table: 'base_sample_mock_records',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_sample_mock_people: {
    indexes: [
      { name: 'base_sample_mock_people_username_key', columns: ['username'], unique: true },
    ],
    foreignKeys: [],
  },
  base_sample_mock_record_tags: {
    indexes: [],
    foreignKeys: [
      {
        name: 'base_sample_mock_record_tags_record_id_fkey',
        columns: ['record_id'],
        table: 'base_sample_mock_records',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_sample_mock_record_tags_tag_id_fkey',
        columns: ['tag_id'],
        table: 'base_sample_mock_tags',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_sample_mock_records: {
    indexes: [
      { name: 'base_sample_mock_records_code_key', columns: ['code'], unique: true },
      { name: 'idx_base_sample_mock_records_parent', columns: ['parent_id'], unique: false },
      { name: 'idx_base_sample_mock_records_status', columns: ['status_id'], unique: false },
      { name: 'idx_base_sample_mock_records_owner', columns: ['owner_id'], unique: false },
      { name: 'idx_base_sample_mock_records_sort', columns: ['sort_order'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_sample_mock_records_parent_id_fkey',
        columns: ['parent_id'],
        table: 'base_sample_mock_records',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_sample_mock_records_status_id_fkey',
        columns: ['status_id'],
        table: 'base_sample_mock_statuses',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_sample_mock_records_owner_id_fkey',
        columns: ['owner_id'],
        table: 'base_sample_mock_people',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_sample_mock_statuses: {
    indexes: [
      { name: 'base_sample_mock_statuses_code_key', columns: ['code'], unique: true },
    ],
    foreignKeys: [],
  },
  base_sample_mock_tags: {
    indexes: [
      { name: 'base_sample_mock_tags_slug_key', columns: ['slug'], unique: true },
    ],
    foreignKeys: [],
  },
  base_scope_membership_events: {
    indexes: [
      { name: 'idx_scope_membership_events_node', columns: ['dimension_key', 'node_id', 'created_at'], unique: false },
      { name: 'idx_scope_membership_events_user', columns: ['user_id', 'created_at'], unique: false },
      { name: 'idx_scope_membership_events_created', columns: ['created_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_scope_membership_events_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_scope_membership_events_actor_user_id_fkey',
        columns: ['actor_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_scope_memberships: {
    indexes: [
      { name: 'uq_scope_memberships_user_dim_node', columns: ['user_id', 'dimension_key', 'node_id'], unique: true },
      { name: 'idx_scope_memberships_node_dim', columns: ['node_id', 'dimension_key'], unique: false },
      { name: 'idx_scope_memberships_user_dim', columns: ['user_id', 'dimension_key'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_scope_memberships_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_scope_role_membership_events: {
    indexes: [
      { name: 'idx_scope_role_membership_events_node', columns: ['dimension_key', 'node_id', 'created_at'], unique: false },
      { name: 'idx_scope_role_membership_events_role', columns: ['role_name', 'created_at'], unique: false },
      { name: 'idx_scope_role_membership_events_created', columns: ['created_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_scope_role_membership_events_actor_user_id_fkey',
        columns: ['actor_user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'SET NULL',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_scope_role_memberships: {
    indexes: [
      { name: 'uq_scope_role_memberships_role_dim_node', columns: ['role_name', 'dimension_key', 'node_id'], unique: true },
      { name: 'idx_scope_role_memberships_node_dim', columns: ['node_id', 'dimension_key'], unique: false },
      { name: 'idx_scope_role_memberships_role_dim', columns: ['role_name', 'dimension_key'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_scope_role_memberships_role_name_fkey',
        columns: ['role_name'],
        table: 'base_roles',
        referencedColumns: ['name'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_settings_attributes: {
    indexes: [
      { name: 'uq_settings_attributes_scope_key', columns: ['scope', 'key'], unique: true },
      { name: 'idx_settings_attributes_scope_active', columns: ['scope', 'is_active', 'view_order', 'id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_settings_attributes_base_info_root_id_fkey',
        columns: ['base_info_root_id'],
        table: 'base_info',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_settings_profile_fields: {
    indexes: [
      { name: 'idx_settings_profile_fields_active', columns: ['is_active', 'view_order', 'profile_field'], unique: false },
    ],
    foreignKeys: [],
  },
  base_settings_sections: {
    indexes: [],
    foreignKeys: [],
  },
  base_user_identities: {
    indexes: [
      { name: 'base_user_identities_provider_id_subject_key', columns: ['provider_id', 'subject'], unique: true },
      { name: 'idx_base_user_identities_user_id', columns: ['user_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_user_identities_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_user_notification_digest_items: {
    indexes: [
      { name: 'idx_user_notification_digest_items_user_pending', columns: ['user_id', 'sent_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_user_notification_digest_items_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_user_notification_preferences: {
    indexes: [
      { name: 'uq_user_notification_preferences_user_event', columns: ['user_id', 'event_type'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_user_notification_preferences_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_user_notifications: {
    indexes: [
      { name: 'idx_base_user_notifications_user_created', columns: ['user_id', 'created_at'], unique: false },
      { name: 'idx_base_user_notifications_user_read', columns: ['user_id', 'read_at'], unique: false },
      { name: 'idx_base_user_notifications_user_seen', columns: ['user_id', 'seen_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_user_notifications_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_user_profiles: {
    indexes: [
      { name: 'idx_base_user_profiles_firstname', columns: ['firstname'], unique: false },
      { name: 'idx_base_user_profiles_lastname', columns: ['lastname'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_user_profiles_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      {
        name: 'base_user_profiles_gender_code_fkey',
        columns: ['gender_code'],
        table: 'base_info',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_user_profiles_person_type_code_fkey',
        columns: ['person_type_code'],
        table: 'base_info',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_user_roles: {
    indexes: [],
    foreignKeys: [
      {
        name: 'base_user_roles_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      {
        name: 'base_user_roles_role_name_fkey',
        columns: ['role_name'],
        table: 'base_roles',
        referencedColumns: ['name'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  },
  base_users: {
    indexes: [
      { name: 'base_users_username_key', columns: ['username'], unique: true },
      { name: 'base_users_email_key', columns: ['email'], unique: true, whereNotNull: 'email' },
      { name: 'idx_base_users_created_at', columns: ['created_at'], unique: false },
      { name: 'idx_base_users_locked', columns: ['locked'], unique: false },
    ],
    foreignKeys: [],
  },
  base_users_attributes: {
    indexes: [
      { name: 'uq_user_attributes_definition_user', columns: ['definition_id', 'user_id'], unique: true },
      { name: 'idx_user_attributes_user', columns: ['user_id', 'definition_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_users_attributes_definition_id_fkey',
        columns: ['definition_id'],
        table: 'base_settings_attributes',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_users_attributes_user_id_fkey',
        columns: ['user_id'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_verified_queries: {
    indexes: [
      { name: 'idx_verified_queries_verified_at', columns: ['verified_at DESC'], unique: false },
      { name: 'idx_verified_queries_operation', columns: ['operation_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_verified_queries_verified_by_fkey',
        columns: ['verified_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_verified_queries_updated_by_fkey',
        columns: ['updated_by'],
        table: 'base_users',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_work_item_attachments: {
    indexes: [
      { name: 'idx_base_work_item_attachments_work_item', columns: ['work_item_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_work_item_attachments_work_item_id_fkey',
        columns: ['work_item_id'],
        table: 'base_work_items',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_work_item_comments: {
    indexes: [
      { name: 'idx_base_work_item_comments_work_item_created', columns: ['work_item_id', 'created_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_work_item_comments_work_item_id_fkey',
        columns: ['work_item_id'],
        table: 'base_work_items',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_work_item_delegation_rules: {
    indexes: [
      { name: 'idx_base_work_item_delegation_rules_user_window', columns: ['user_id', 'start_at', 'end_at'], unique: false },
    ],
    foreignKeys: [],
  },
  base_work_item_escalations: {
    indexes: [
      { name: 'uq_base_work_item_escalations_replay_fence', columns: ['work_item_id', 'policy_step_key', 'execution_number'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_work_item_escalations_work_item_id_fkey',
        columns: ['work_item_id'],
        table: 'base_work_items',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_work_item_saved_filters: {
    indexes: [
      { name: 'idx_base_work_item_saved_filters_user', columns: ['user_id'], unique: false },
    ],
    foreignKeys: [],
  },
  base_work_item_transitions: {
    indexes: [
      { name: 'idx_base_work_item_transitions_item_time', columns: ['work_item_id', 'occurred_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_work_item_transitions_work_item_id_fkey',
        columns: ['work_item_id'],
        table: 'base_work_items',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_work_items: {
    indexes: [
      { name: 'base_work_items_node_instance_id_key', columns: ['node_instance_id'], unique: true },
      { name: 'idx_base_work_items_inbox_default_order', columns: ['status', 'priority DESC', 'created_at', 'id'], unique: false },
      { name: 'idx_base_work_items_status_created_escalation_scan', columns: ['status', 'created_at'], unique: false },
      { name: 'idx_base_work_items_claimed_by_status', columns: ['claimed_by_user_id', 'status'], unique: false },
      { name: 'idx_base_work_items_instance', columns: ['workflow_instance_id'], unique: false },
      { name: 'idx_base_work_items_resolved_user_inbox', columns: ['resolved_user_id', 'status', 'priority DESC', 'created_at', 'id'], unique: false },
      { name: 'idx_base_work_items_resolved_role_inbox', columns: ['resolved_role_id', 'status', 'priority DESC', 'created_at', 'id'], unique: false },
      { name: 'idx_base_work_items_approval_group', columns: ['approval_group_key'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_work_items_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_work_items_node_instance_id_fkey',
        columns: ['node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_branch_tokens: {
    indexes: [
      { name: 'uq_base_workflow_branch_tokens_split_edge', columns: ['workflow_instance_id', 'split_node_key', 'branch_edge_key'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_branch_tokens_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_business_hours_calendar: {
    indexes: [],
    foreignKeys: [],
  },
  base_workflow_dead_letters: {
    indexes: [
      { name: 'uq_base_workflow_dead_letters_node', columns: ['node_instance_id'], unique: true },
      { name: 'idx_base_workflow_dead_letters_status_created', columns: ['status', 'created_at'], unique: false },
      { name: 'idx_base_workflow_dead_letters_instance', columns: ['workflow_instance_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_dead_letters_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_dead_letters_node_instance_id_fkey',
        columns: ['node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_definitions: {
    indexes: [
      { name: 'uq_base_workflow_definitions_scope_key', columns: ['scope_key', 'key'], unique: true },
      { name: 'idx_base_workflow_definitions_lifecycle', columns: ['lifecycle_status'], unique: false },
      { name: 'idx_base_workflow_definitions_current_revision', columns: ['current_published_revision_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_definitions_current_published_revision_id_fkey',
        columns: ['current_published_revision_id'],
        table: 'base_workflow_revisions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_designer_views: {
    indexes: [
      { name: 'uq_base_workflow_designer_views_draft_identity', columns: ['draft_identity_key'], unique: true },
      { name: 'uq_base_workflow_designer_views_revision_identity', columns: ['revision_identity_key'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_designer_views_workflow_definition_id_fkey',
        columns: ['workflow_definition_id'],
        table: 'base_workflow_definitions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_designer_views_workflow_revision_id_fkey',
        columns: ['workflow_revision_id'],
        table: 'base_workflow_revisions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_event_inbox: {
    indexes: [
      { name: 'uq_base_workflow_event_inbox_dedup', columns: ['event_source_identity', 'deduplication_key'], unique: true },
      { name: 'idx_base_workflow_event_inbox_recheck_scan', columns: ['status', 'recheck_until'], unique: false },
      { name: 'idx_base_workflow_event_inbox_correlation_lookup', columns: ['event_name', 'correlation_value_hash', 'status'], unique: false },
    ],
    foreignKeys: [],
  },
  base_workflow_execution_attempts: {
    indexes: [
      { name: 'uq_base_workflow_execution_attempts_node_seq', columns: ['node_instance_id', 'attempt_number'], unique: true },
      { name: 'idx_base_workflow_execution_attempts_logical_invocation', columns: ['node_instance_id', 'logical_invocation_id'], unique: false },
      { name: 'idx_base_workflow_execution_attempts_instance', columns: ['workflow_instance_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_execution_attempts_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_execution_attempts_node_instance_id_fkey',
        columns: ['node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_instances: {
    indexes: [
      { name: 'idx_base_workflow_instances_revision', columns: ['workflow_revision_id'], unique: false },
      { name: 'idx_base_workflow_instances_status', columns: ['status'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_instances_workflow_revision_id_fkey',
        columns: ['workflow_revision_id'],
        table: 'base_workflow_revisions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_join_arrivals: {
    indexes: [
      { name: 'uq_base_workflow_join_arrivals_join_token', columns: ['join_node_instance_id', 'branch_token_id'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_join_arrivals_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_join_arrivals_join_node_instance_id_fkey',
        columns: ['join_node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_join_arrivals_branch_token_id_fkey',
        columns: ['branch_token_id'],
        table: 'base_workflow_branch_tokens',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_node_instances: {
    indexes: [
      { name: 'uq_base_workflow_node_instances_occurrence', columns: ['workflow_instance_id', 'semantic_node_key'], unique: true },
      { name: 'idx_base_workflow_node_instances_claim_scan', columns: ['status', 'next_eligible_at'], unique: false },
      { name: 'idx_base_workflow_node_instances_instance_status', columns: ['workflow_instance_id', 'status'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_node_instances_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_node_instances_branch_token_id_fkey',
        columns: ['branch_token_id'],
        table: 'base_workflow_branch_tokens',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_revisions: {
    indexes: [
      { name: 'uq_base_workflow_revisions_definition_number', columns: ['workflow_definition_id', 'revision_number'], unique: true },
      { name: 'idx_base_workflow_revisions_definition_pub_status', columns: ['workflow_definition_id', 'publication_status'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_revisions_workflow_definition_id_fkey',
        columns: ['workflow_definition_id'],
        table: 'base_workflow_definitions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_secret_references: {
    indexes: [
      { name: 'uq_base_workflow_secret_references_name', columns: ['name'], unique: true },
    ],
    foreignKeys: [],
  },
  base_workflow_simulation_runs: {
    indexes: [
      { name: 'idx_base_workflow_simulation_runs_def_status_created', columns: ['workflow_definition_id', 'status', 'created_at'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_simulation_runs_workflow_definition_id_fkey',
        columns: ['workflow_definition_id'],
        table: 'base_workflow_definitions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_traces: {
    indexes: [
      { name: 'uq_base_workflow_traces_instance_sequence', columns: ['workflow_instance_id', 'sequence_number'], unique: true },
      { name: 'idx_base_workflow_traces_instance_type', columns: ['workflow_instance_id', 'trace_type'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_traces_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_traces_node_instance_id_fkey',
        columns: ['node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_validation_reports: {
    indexes: [
      { name: 'idx_base_workflow_validation_reports_def_draft', columns: ['workflow_definition_id', 'draft_version'], unique: false },
      { name: 'idx_base_workflow_validation_reports_revision', columns: ['revision_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_validation_reports_workflow_definition_id_fkey',
        columns: ['workflow_definition_id'],
        table: 'base_workflow_definitions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_validation_reports_revision_id_fkey',
        columns: ['revision_id'],
        table: 'base_workflow_revisions',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_vector_documents: {
    indexes: [
      { name: 'uq_base_workflow_vector_documents_collection_key', columns: ['collection', 'document_key'], unique: true },
      { name: 'idx_base_workflow_vector_documents_collection', columns: ['collection'], unique: false },
    ],
    foreignKeys: [],
  },
  base_workflow_waits: {
    indexes: [
      { name: 'base_workflow_waits_owning_node_instance_id_key', columns: ['owning_node_instance_id'], unique: true },
      { name: 'base_workflow_waits_work_item_id_key', columns: ['work_item_id'], unique: true, whereNotNull: 'work_item_id' },
      { name: 'idx_base_workflow_waits_status_due', columns: ['status', 'due_at'], unique: false },
      { name: 'idx_base_workflow_waits_event_correlation', columns: ['event_name', 'correlation_value_hash', 'status'], unique: false },
      { name: 'idx_base_workflow_waits_child_instance', columns: ['child_instance_id'], unique: false },
      { name: 'idx_base_workflow_waits_instance', columns: ['workflow_instance_id'], unique: false },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_waits_workflow_instance_id_fkey',
        columns: ['workflow_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_waits_owning_node_instance_id_fkey',
        columns: ['owning_node_instance_id'],
        table: 'base_workflow_node_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_waits_child_instance_id_fkey',
        columns: ['child_instance_id'],
        table: 'base_workflow_instances',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
      {
        name: 'base_workflow_waits_work_item_id_fkey',
        columns: ['work_item_id'],
        table: 'base_work_items',
        referencedColumns: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      },
    ],
  },
  base_workflow_webhook_bindings: {
    indexes: [
      { name: 'base_workflow_webhook_bindings_workflow_definition_id_key', columns: ['workflow_definition_id'], unique: true },
      { name: 'base_workflow_webhook_bindings_secret_hash_key', columns: ['secret_hash'], unique: true },
    ],
    foreignKeys: [
      {
        name: 'base_workflow_webhook_bindings_workflow_definition_id_fkey',
        columns: ['workflow_definition_id'],
        table: 'base_workflow_definitions',
        referencedColumns: ['id'],
        onDelete: 'CASCADE',
        onUpdate: 'NO ACTION',
      },
    ],
  },
};
