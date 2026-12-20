-- #112 Phase 4 — DB Enrichment export translations.
-- base_db_enrichment_translations: one row per text translated for an export (the text's hash, the
-- language, the translation and the model that made it). The same text in the same language is
-- translated once. It lives in AppEndO's own database; the documented database is never changed.
-- requires: dbo.base_db_enrichment_runs
IF OBJECT_ID(N'dbo.base_db_enrichment_translations', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_translations] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [language] nvarchar(8) NOT NULL,
    [source_hash] nvarchar(64) NOT NULL,
    [source_text] nvarchar(max) NOT NULL,
    [translated_text] nvarchar(max) NOT NULL,
    [model_id] nvarchar(200) NULL,
    [created_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_translations_created_at_df] DEFAULT (getdate()),
    CONSTRAINT [base_db_enrichment_translations_pkey] PRIMARY KEY CLUSTERED ([id])
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_translations_text] ON dbo.[base_db_enrichment_translations] ([language], [source_hash]);
END;
