-- #112 Phase 5 — DB Enrichment search index.
-- base_db_enrichment_embeddings: one row per object, column or glossary term of a data source, with
-- the short text that describes it and its embedding from one local model (a Float32 vector in
-- base64). A text is embedded again only when it changes; another model gets its own rows. It lives
-- in AppEndO's own database; the documented database is never changed.
-- requires: dbo.base_db_enrichment_runs
IF OBJECT_ID(N'dbo.base_db_enrichment_embeddings', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_db_enrichment_embeddings] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [data_source_id] nvarchar(200) NOT NULL,
    [model_id] nvarchar(120) NOT NULL,
    [doc_key] nvarchar(1000) NOT NULL,
    [doc_hash] nvarchar(64) NOT NULL,
    [kind] nvarchar(16) NOT NULL,
    [object_type] nvarchar(16) NULL,
    [object_name] nvarchar(400) NULL,
    [column_name] nvarchar(400) NULL,
    [term] nvarchar(200) NULL,
    [text] nvarchar(max) NOT NULL,
    [text_hash] nvarchar(64) NOT NULL,
    [vector] nvarchar(max) NOT NULL,
    [updated_at] datetime2(7) NULL CONSTRAINT [base_db_enrichment_embeddings_updated_at_df] DEFAULT (getdate()),
    CONSTRAINT [base_db_enrichment_embeddings_pkey] PRIMARY KEY CLUSTERED ([id])
  );
  CREATE UNIQUE INDEX [uq_db_enrichment_embeddings_doc] ON dbo.[base_db_enrichment_embeddings] ([data_source_id], [model_id], [doc_hash]);
END;
