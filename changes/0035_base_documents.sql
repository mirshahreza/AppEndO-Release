-- #203 - documents the assistant can find and read, and files it makes: a user's own (scope
-- 'personal') or the organization's ('organization', roles NULL = everyone signed in). The bytes
-- are in the File Store (base_files); body_text is what the file says, search_text the same text
-- folded for search.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_documents', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_documents] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [document_key] nvarchar(36) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [scope] nvarchar(16) NOT NULL,
    [roles] nvarchar(max) NULL,
    [title] nvarchar(200) NOT NULL,
    [file_key] nvarchar(64) NOT NULL,
    [file_name] nvarchar(260) NOT NULL,
    [mime_type] nvarchar(120) NOT NULL,
    [size_bytes] bigint NOT NULL,
    [body_text] nvarchar(max) NOT NULL,
    [search_text] nvarchar(max) NOT NULL,
    [is_cut] bit NOT NULL CONSTRAINT [base_documents_is_cut_df] DEFAULT (0),
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_documents_created_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_documents_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_documents_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id])
  );
  CREATE UNIQUE INDEX [uq_documents_document_key] ON dbo.[base_documents] ([document_key]);
  CREATE INDEX [idx_documents_scope_owner] ON dbo.[base_documents] ([scope], [owner_user_id]);
END;
