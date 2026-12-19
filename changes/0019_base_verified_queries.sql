-- #31 decision 16 — the verified-query library: a question answered correctly, saved with how it
-- was answered (answer_json: a SavedOperationReference, or read-only SQL for admins and developers),
-- who verified it and when. The assistant looks these up first for a data question.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_verified_queries', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_verified_queries] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [question_text] nvarchar(2000) NOT NULL,
    [question_culture] nvarchar(32) NOT NULL,
    [alternate_questions_json] nvarchar(max) NULL,
    [answer_kind] nvarchar(16) NOT NULL,
    [answer_json] nvarchar(max) NOT NULL,
    [operation_id] nvarchar(200) NULL,
    [data_source_id] nvarchar(200) NULL,
    [edge_model_ids_json] nvarchar(max) NULL,
    [note] nvarchar(2000) NULL,
    [verified_by] bigint NOT NULL,
    [verified_at] datetimeoffset NOT NULL CONSTRAINT [base_verified_queries_verified_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NULL,
    [updated_by] bigint NULL,
    CONSTRAINT [base_verified_queries_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_verified_queries_verified_by_fkey] FOREIGN KEY ([verified_by]) REFERENCES dbo.[base_users] ([id]),
    CONSTRAINT [base_verified_queries_updated_by_fkey] FOREIGN KEY ([updated_by]) REFERENCES dbo.[base_users] ([id])
  );
  CREATE INDEX [idx_verified_queries_verified_at] ON dbo.[base_verified_queries] ([verified_at] DESC);
  CREATE INDEX [idx_verified_queries_operation] ON dbo.[base_verified_queries] ([operation_id]);
END;
