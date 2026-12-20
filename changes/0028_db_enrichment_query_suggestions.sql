-- #112 Phase 6c — DB Enrichment verified-query suggestions.
-- base_db_enrichment_query_suggestions: for the most run SELECT shapes of a data source's query log, a
-- question a model wrote (it saw only the shape, every value replaced by ?). An admin approves (a
-- verified query is saved), edits or rejects each; the row stays so the shape is not suggested again.
-- It lives in AppEndO's own database; the documented database is only read.
-- requires: dbo.base_db_enrichment_query_patterns
IF OBJECT_ID(N'dbo.base_db_enrichment_query_suggestions', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_query_suggestions] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [query_hash] nvarchar(64) NOT NULL,
    [query_text] nvarchar(max) NOT NULL,
    [question_text] nvarchar(2000) NOT NULL,
    [executions] bigint NOT NULL CONSTRAINT [base_db_enrichment_query_suggestions_executions_df] DEFAULT (0),
    [status] nvarchar(16) NOT NULL CONSTRAINT [base_db_enrichment_query_suggestions_status_df] DEFAULT (N'pending'),
    [verified_query_id] bigint NULL,
    [run_id] bigint NULL,
    [created_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_query_suggestions_created_at_df] DEFAULT (getdate()),
    [updated_at] datetime2(7) NULL,
    [updated_by] bigint NULL,
    CONSTRAINT [base_db_enrichment_query_suggestions_pkey] PRIMARY KEY CLUSTERED ([id])
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_query_suggestions_hash] ON dbo.[base_db_enrichment_query_suggestions] ([data_source_id], [query_hash]);
END;
