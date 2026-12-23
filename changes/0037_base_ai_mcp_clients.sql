-- #203 — the key of an outside program that connects over MCP: one key per program, tied to the one
-- user it acts as. Only the SHA-256 of the key is kept (`key_hash`); `key_hint` is its last characters.
-- Deleting a user deletes their keys; `revoked_by_user_id` has no foreign key.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_mcp_clients', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_mcp_clients] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [client_key] nvarchar(36) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [name] nvarchar(100) NOT NULL,
    [key_hash] nvarchar(64) NOT NULL,
    [key_hint] nvarchar(8) NOT NULL,
    [access] nvarchar(16) NOT NULL,
    [expires_at] datetimeoffset NOT NULL,
    [last_used_at] datetimeoffset NULL,
    [revoked_at] datetimeoffset NULL,
    [revoked_by_user_id] bigint NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_mcp_clients_created_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_mcp_clients_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_mcp_clients_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_ai_mcp_clients_client_key] ON dbo.[base_ai_mcp_clients] ([client_key]);
  CREATE UNIQUE INDEX [uq_ai_mcp_clients_key_hash] ON dbo.[base_ai_mcp_clients] ([key_hash]);
  CREATE INDEX [idx_ai_mcp_clients_owner_created] ON dbo.[base_ai_mcp_clients] ([owner_user_id], [created_at] DESC);
END;
