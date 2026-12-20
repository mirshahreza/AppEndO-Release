-- #112 Phase 4 — DB Enrichment business domains and glossary.
-- base_db_enrichment_domains: one row per business domain of a data source (name, description, the
-- objects in it as JSON with why each is there, cohesion, confidence, status). A person's name,
-- description and placements stay through later runs.
-- base_db_enrichment_terms: one row per glossary term (meaning, other words for it, the domains and
-- the objects and columns it lives in). A term a person wrote, confirmed or removed stays as it is.
-- Both live in AppEndO's own database; the documented database is never changed.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_db_enrichment_domains', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_domains] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [domain_key] nvarchar(120) NOT NULL,
    [name] nvarchar(200) NOT NULL,
    [description] nvarchar(max) NULL,
    [members_json] nvarchar(max) NOT NULL CONSTRAINT [base_db_enrichment_domains_members_json_df] DEFAULT (N'[]'),
    [members_hash] nvarchar(64) NULL,
    [cohesion] float NULL,
    [confidence] float NULL,
    [status] nvarchar(16) NOT NULL CONSTRAINT [base_db_enrichment_domains_status_df] DEFAULT (N'inferred'),
    [last_run_id] bigint NULL,
    [created_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_domains_created_at_df] DEFAULT (getdate()),
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_domains_updated_at_df] DEFAULT (getdate()),
    [updated_by] bigint NULL,
    CONSTRAINT [base_db_enrichment_domains_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [base_db_enrichment_domains_updated_by_fkey] FOREIGN KEY ([updated_by]) REFERENCES dbo.[base_users] ([id]) ON DELETE SET NULL
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_domains_key] ON dbo.[base_db_enrichment_domains] ([data_source_id], [domain_key]);
END;

IF OBJECT_ID(N'dbo.base_db_enrichment_terms', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_terms] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [term_key] nvarchar(200) NOT NULL,
    [term] nvarchar(200) NOT NULL,
    [definition] nvarchar(max) NOT NULL,
    [synonyms_json] nvarchar(max) NULL,
    [domain_keys_json] nvarchar(max) NULL,
    [refs_json] nvarchar(max) NULL,
    [confidence] float NULL,
    [status] nvarchar(16) NOT NULL CONSTRAINT [base_db_enrichment_terms_status_df] DEFAULT (N'inferred'),
    [last_run_id] bigint NULL,
    [created_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_terms_created_at_df] DEFAULT (getdate()),
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_terms_updated_at_df] DEFAULT (getdate()),
    [updated_by] bigint NULL,
    CONSTRAINT [base_db_enrichment_terms_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [base_db_enrichment_terms_updated_by_fkey] FOREIGN KEY ([updated_by]) REFERENCES dbo.[base_users] ([id]) ON DELETE SET NULL
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_terms_key] ON dbo.[base_db_enrichment_terms] ([data_source_id], [term_key]);
END;
