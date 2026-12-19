-- #31 Phase 1 — the File Store: files by reference with an owner. Bytes live on disk under
-- workspace/files/ (storage_key); messages hold file_key, never base64.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_files', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_files] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [file_key] nvarchar(64) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [purpose] nvarchar(40) NOT NULL,
    [name] nvarchar(260) NOT NULL,
    [mime_type] nvarchar(120) NOT NULL,
    [size_bytes] bigint NOT NULL,
    [sha256] nvarchar(64) NOT NULL,
    [storage_key] nvarchar(400) NOT NULL,
    [created_at] datetimeoffset NULL CONSTRAINT [base_files_created_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_files_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_files_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id])
  );
  CREATE UNIQUE INDEX [uq_files_file_key] ON dbo.[base_files] ([file_key]);
  CREATE INDEX [idx_files_owner_created] ON dbo.[base_files] ([owner_user_id], [created_at] DESC);
END;
