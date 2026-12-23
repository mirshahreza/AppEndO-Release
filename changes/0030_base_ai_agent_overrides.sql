-- #242 — what an admin changed about an agent or a skill (Settings, AI Models, Agents). The definitions
-- stay in core code or in the package ZIP; this table holds only the differences, one row per target. `updated_by_user_id` names a row of base_users, with no foreign key.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_agent_overrides', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_agent_overrides] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [target_kind] nvarchar(16) NOT NULL,
    [target_key] nvarchar(200) NOT NULL,
    [enabled] bit NOT NULL CONSTRAINT [base_ai_agent_overrides_enabled_df] DEFAULT ((1)),
    [model_id] nvarchar(128) NULL,
    [autonomy_max] nvarchar(16) NULL,
    [extra_instructions] nvarchar(max) NULL,
    [limits] nvarchar(max) NULL,
    [updated_by_user_id] bigint NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_agent_overrides_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_agent_overrides_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_agent_overrides_pkey] PRIMARY KEY ([id])
  );
  CREATE UNIQUE INDEX [uq_ai_agent_overrides_target] ON dbo.[base_ai_agent_overrides] ([target_kind], [target_key]);
END;
