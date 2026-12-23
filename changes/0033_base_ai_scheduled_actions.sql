-- #203 — what a user asked to happen later: a reminder, or work the assistant does under their
-- grant; once, on a schedule or after an event. Each due time is one row of the runs table, unique
-- by `slot_key`, so it never runs twice. Deleting a user deletes both.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_scheduled_actions', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_scheduled_actions] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [action_key] nvarchar(36) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [kind] nvarchar(16) NOT NULL,
    [title] nvarchar(200) NOT NULL,
    [instructions] nvarchar(max) NOT NULL,
    [trigger_kind] nvarchar(16) NOT NULL,
    [cron] nvarchar(120) NULL,
    [run_at] datetimeoffset NULL,
    [event_type] nvarchar(200) NULL,
    [time_zone] nvarchar(64) NOT NULL,
    [grant_key] nvarchar(36) NULL,
    [skill_id] nvarchar(200) NULL,
    [model_id] nvarchar(200) NULL,
    [audience] nvarchar(1000) NULL,
    [status] nvarchar(16) NOT NULL,
    [status_reason] nvarchar(64) NULL,
    [next_run_at] datetimeoffset NULL,
    [last_run_at] datetimeoffset NULL,
    [failure_streak] int NOT NULL CONSTRAINT [base_ai_scheduled_actions_failure_streak_df] DEFAULT (0),
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_scheduled_actions_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_scheduled_actions_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_scheduled_actions_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_scheduled_actions_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_ai_scheduled_actions_action_key] ON dbo.[base_ai_scheduled_actions] ([action_key]);
  CREATE INDEX [idx_ai_scheduled_actions_owner_created] ON dbo.[base_ai_scheduled_actions] ([owner_user_id], [created_at] DESC);
  CREATE INDEX [idx_ai_scheduled_actions_status_next] ON dbo.[base_ai_scheduled_actions] ([status], [next_run_at]);
END;

IF OBJECT_ID(N'dbo.base_ai_scheduled_runs', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_scheduled_runs] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [run_key] nvarchar(36) NOT NULL,
    [action_id] bigint NOT NULL,
    [slot_key] nvarchar(200) NOT NULL,
    [due_at] datetimeoffset NOT NULL,
    [is_late] bit NOT NULL CONSTRAINT [base_ai_scheduled_runs_is_late_df] DEFAULT (0),
    [event_text] nvarchar(max) NULL,
    [status] nvarchar(24) NOT NULL,
    [reason] nvarchar(64) NULL,
    [attempt] int NOT NULL CONSTRAINT [base_ai_scheduled_runs_attempt_df] DEFAULT (1),
    [not_before] datetimeoffset NOT NULL,
    [job_id] bigint NULL,
    [agent_run_id] nvarchar(36) NULL,
    [result_text] nvarchar(max) NULL,
    [error] nvarchar(1000) NULL,
    [started_at] datetimeoffset NULL,
    [finished_at] datetimeoffset NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_scheduled_runs_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_scheduled_runs_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_scheduled_runs_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_scheduled_runs_action_id_fkey] FOREIGN KEY ([action_id]) REFERENCES dbo.[base_ai_scheduled_actions] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_ai_scheduled_runs_run_key] ON dbo.[base_ai_scheduled_runs] ([run_key]);
  CREATE UNIQUE INDEX [uq_ai_scheduled_runs_action_slot] ON dbo.[base_ai_scheduled_runs] ([action_id], [slot_key]);
  CREATE INDEX [idx_ai_scheduled_runs_status_not_before] ON dbo.[base_ai_scheduled_runs] ([status], [not_before]);
END;
