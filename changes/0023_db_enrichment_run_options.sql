-- #112 Phase 2 — DB Enrichment run options.
-- base_db_enrichment_runs.options_json: the run's limits (tokens, cost, minutes), the limit that
-- paused it, the objects it had finished when it paused, and the paused run it resumes (JSON).
-- requires: dbo.base_db_enrichment_runs
IF OBJECT_ID(N'dbo.base_db_enrichment_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_db_enrichment_runs', N'options_json') IS NULL
  ALTER TABLE dbo.[base_db_enrichment_runs] ADD [options_json] nvarchar(max) NULL;
