-- #112 Phase 6 — DB Enrichment query log.
-- base_db_enrichment_query_patterns: the most executed query shapes read from a data source's own query
-- log (SQL Server Query Store or plan cache, PostgreSQL pg_stat_statements, MySQL performance_schema),
-- with every literal replaced by ?, how often and how long they ran, and the tables and joins they use.
-- Each run refills a data source's rows. It lives in AppEndO's own database; the documented database
-- is only read.
-- requires: dbo.base_db_enrichment_runs
IF OBJECT_ID(N'dbo.base_db_enrichment_query_patterns', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_query_patterns] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [query_hash] nvarchar(64) NOT NULL,
    [query_text] nvarchar(max) NOT NULL,
    [statement_kind] nvarchar(16) NOT NULL,
    [executions] bigint NOT NULL CONSTRAINT [base_db_enrichment_query_patterns_executions_df] DEFAULT (0),
    [avg_duration_ms] float NULL,
    [last_executed_at] datetime2(7) NULL,
    [tables_json] nvarchar(max) NOT NULL,
    [joins_json] nvarchar(max) NOT NULL,
    [log_source] nvarchar(32) NOT NULL,
    [run_id] bigint NULL,
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_query_patterns_updated_at_df] DEFAULT (getdate()),
    CONSTRAINT [base_db_enrichment_query_patterns_pkey] PRIMARY KEY CLUSTERED ([id])
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_query_patterns_hash] ON dbo.[base_db_enrichment_query_patterns] ([data_source_id], [query_hash]);
END;
