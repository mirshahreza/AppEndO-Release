-- #31 decision 22 — per-user assistant memory: short facts and preferences one user asked the
-- assistant to remember. Only that user's runs read them; the user sees, adds and deletes them in
-- the chat panel (My assistant memory). The shared workspace memory (read_memory / write_memory,
-- .appendo/workspace-memory.json) stays separate and is for developers. Deleting a user deletes
-- their memories.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_user_memories', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_user_memories] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [user_id] bigint NOT NULL,
    [text] nvarchar(500) NOT NULL,
    [source] nvarchar(16) NOT NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_user_memories_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_user_memories_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_user_memories_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_user_memories_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE INDEX [idx_ai_user_memories_user_updated] ON dbo.[base_ai_user_memories] ([user_id], [updated_at] DESC);
END;
