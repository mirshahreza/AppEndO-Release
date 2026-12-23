-- #243 — what a user allowed a background agent run to do for them: which operations, up to which
-- risk, for one piece of work, until when. `operations` is JSON (the saved contract of each one).
-- Deleting a user deletes their grants; `revoked_by_user_id` has no foreign key.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_delegated_grants', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_delegated_grants] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [grant_key] nvarchar(36) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [subject_kind] nvarchar(32) NOT NULL,
    [subject_id] nvarchar(128) NOT NULL,
    [title] nvarchar(200) NOT NULL,
    [agent_key] nvarchar(200) NULL,
    [skill_id] nvarchar(200) NULL,
    [skill_version] int NULL,
    [operations] nvarchar(max) NOT NULL,
    [max_risk] nvarchar(16) NOT NULL,
    [created_via] nvarchar(16) NOT NULL,
    [expires_at] datetimeoffset NOT NULL,
    [renewal_reminded_at] datetimeoffset NULL,
    [last_used_at] datetimeoffset NULL,
    [revoked_at] datetimeoffset NULL,
    [revoked_by_user_id] bigint NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_delegated_grants_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_delegated_grants_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_delegated_grants_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_delegated_grants_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_ai_delegated_grants_grant_key] ON dbo.[base_ai_delegated_grants] ([grant_key]);
  CREATE INDEX [idx_ai_delegated_grants_owner_created] ON dbo.[base_ai_delegated_grants] ([owner_user_id], [created_at] DESC);
END;
