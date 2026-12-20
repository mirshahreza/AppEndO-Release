-- #112 Phase 1 — DB Enrichment knowledge store.
-- base_db_enrichment_items: one row per object (table, view, procedure, function, trigger) and per
-- column, parameter and relation of it, with description, structured details (profile, glossary,
-- definition, dependencies), evidence, confidence, status and importance. It replaces
-- base_db_enrichment_knowledge (one row per table with columns as JSON), which is dropped: what the
-- engine inferred is rebuilt by the next run, and human answers live on in
-- base_db_enrichment_questions and are applied again by every run.
-- base_db_enrichment_settings: per data source settings (JSON; the code's defaults fill gaps).
-- base_db_enrichment_runs: run mode, pipeline stage and the status of each optional source.
-- requires: dbo.base_users, dbo.base_db_enrichment_runs
IF OBJECT_ID(N'dbo.base_db_enrichment_items', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_items] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [item_kind] nvarchar(16) NOT NULL,
    [object_type] nvarchar(16) NOT NULL,
    [object_name] nvarchar(256) NOT NULL,
    [item_name] nvarchar(256) NOT NULL CONSTRAINT [base_db_enrichment_items_item_name_df] DEFAULT (N''),
    [description] nvarchar(max) NULL,
    [details_json] nvarchar(max) NULL,
    [evidence_json] nvarchar(max) NULL,
    [confidence] float NULL,
    [confidence_basis] nvarchar(32) NULL,
    [status] nvarchar(16) NOT NULL CONSTRAINT [base_db_enrichment_items_status_df] DEFAULT (N'pending'),
    [importance] float NULL,
    [definition_hash] nvarchar(64) NULL,
    [stale_since] datetime2(7) NULL,
    [last_run_id] bigint NULL,
    [created_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_items_created_at_df] DEFAULT (getdate()),
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_items_updated_at_df] DEFAULT (getdate()),
    [updated_by] bigint NULL,
    CONSTRAINT [base_db_enrichment_items_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [base_db_enrichment_items_updated_by_fkey] FOREIGN KEY ([updated_by]) REFERENCES dbo.[base_users] ([id]) ON DELETE SET NULL
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_items_key] ON dbo.[base_db_enrichment_items] ([data_source_id], [item_kind], [object_type], [object_name], [item_name]);
  CREATE INDEX [idx_db_enrichment_items_object] ON dbo.[base_db_enrichment_items] ([data_source_id], [object_type], [object_name]);
END;

IF OBJECT_ID(N'dbo.base_db_enrichment_settings', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_settings] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [settings_json] nvarchar(max) NOT NULL CONSTRAINT [base_db_enrichment_settings_settings_json_df] DEFAULT (N'{}'),
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_settings_updated_at_df] DEFAULT (getdate()),
    [updated_by] bigint NULL,
    CONSTRAINT [base_db_enrichment_settings_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [base_db_enrichment_settings_updated_by_fkey] FOREIGN KEY ([updated_by]) REFERENCES dbo.[base_users] ([id]) ON DELETE SET NULL
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_settings_source] ON dbo.[base_db_enrichment_settings] ([data_source_id]);
END;

IF OBJECT_ID(N'dbo.base_db_enrichment_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_db_enrichment_runs', N'mode') IS NULL
  ALTER TABLE dbo.[base_db_enrichment_runs] ADD [mode] nvarchar(32) NOT NULL CONSTRAINT [base_db_enrichment_runs_mode_df] DEFAULT (N'incremental');

IF OBJECT_ID(N'dbo.base_db_enrichment_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_db_enrichment_runs', N'stage') IS NULL
  ALTER TABLE dbo.[base_db_enrichment_runs] ADD [stage] nvarchar(32) NULL;

IF OBJECT_ID(N'dbo.base_db_enrichment_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_db_enrichment_runs', N'resource_status_json') IS NULL
  ALTER TABLE dbo.[base_db_enrichment_runs] ADD [resource_status_json] nvarchar(max) NULL;

IF OBJECT_ID(N'dbo.base_db_enrichment_knowledge', N'U') IS NOT NULL
  DROP TABLE dbo.[base_db_enrichment_knowledge];
