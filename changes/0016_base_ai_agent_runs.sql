-- #31 Phase 1 — EndO agent runs as records (owner, trigger, status). Stream events are
-- base_record_events rows on subject_kind base_ai_agent_runs.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_agent_runs', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_agent_runs] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [run_key] nvarchar(64) NOT NULL,
    [user_id] bigint NOT NULL,
    [chat_session_id] bigint NULL,
    [trigger] nvarchar(32) NOT NULL,
    [status] nvarchar(32) NOT NULL,
    [error] nvarchar(max) NULL,
    [cancel_requested_at] datetimeoffset NULL,
    [heartbeat_at] datetimeoffset NULL CONSTRAINT [base_ai_agent_runs_heartbeat_at_df] DEFAULT (sysdatetimeoffset()),
    [started_at] datetimeoffset NULL CONSTRAINT [base_ai_agent_runs_started_at_df] DEFAULT (sysdatetimeoffset()),
    [ended_at] datetimeoffset NULL,
    CONSTRAINT [base_ai_agent_runs_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_agent_runs_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES dbo.[base_users] ([id])
  );
  CREATE UNIQUE INDEX [uq_ai_agent_runs_run_key] ON dbo.[base_ai_agent_runs] ([run_key]);
  CREATE INDEX [idx_ai_agent_runs_session_started] ON dbo.[base_ai_agent_runs] ([chat_session_id], [started_at] DESC);
  CREATE INDEX [idx_ai_agent_runs_user_started] ON dbo.[base_ai_agent_runs] ([user_id], [started_at] DESC);
END;
