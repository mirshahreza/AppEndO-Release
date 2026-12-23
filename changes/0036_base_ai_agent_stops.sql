-- #203 — emergency stops of the assistant (Settings, AI Models, Emergency stop): for everyone, one package or one user.
-- One row per stop that holds now; lifting it deletes the row. `created_by_user_id` names a row of base_users, with no foreign key.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_agent_stops', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_agent_stops] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [scope] nvarchar(16) NOT NULL,
    [target_key] nvarchar(200) NOT NULL,
    [reason] nvarchar(500) NULL,
    [created_by_user_id] bigint NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_agent_stops_created_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_agent_stops_pkey] PRIMARY KEY ([id])
  );
  CREATE UNIQUE INDEX [uq_ai_agent_stops_target] ON dbo.[base_ai_agent_stops] ([scope], [target_key]);
END;
