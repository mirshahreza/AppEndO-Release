-- #31 decision 28 — usage ledger of model calls: one row per call (each step of a tool loop, each
-- embeddings call), written by the AI SDK adapter's metering middleware. `roles` holds the user's
-- roles at the time, comma-wrapped (",ADMIN,DEVELOPER,") so a role budget can match one role.
-- `cost_micros` is computed when the row is written, from the model's price in Settings →
-- AI Models (0 when the model has no price). Rows older than 400 days are pruned daily. This is a
-- ledger, not a record history (no base_record_events rows). Deleting a user keeps their rows.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_usage', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_usage] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [occurred_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_usage_occurred_at_df] DEFAULT (sysdatetimeoffset()),
    [user_id] bigint NULL,
    [roles] nvarchar(512) NULL,
    [model_id] nvarchar(128) NOT NULL,
    [provider] nvarchar(32) NOT NULL,
    [kind] nvarchar(64) NOT NULL,
    [run_key] nvarchar(64) NULL,
    [chat_session_id] bigint NULL,
    [audience] nvarchar(16) NULL,
    [input_tokens] int NOT NULL,
    [output_tokens] int NOT NULL,
    [cached_input_tokens] int NOT NULL,
    [cost_micros] bigint NOT NULL,
    [currency] nvarchar(3) NOT NULL,
    CONSTRAINT [base_ai_usage_pkey] PRIMARY KEY ([id])
  );
  CREATE INDEX [idx_ai_usage_occurred] ON dbo.[base_ai_usage] ([occurred_at]);
  CREATE INDEX [idx_ai_usage_user_occurred] ON dbo.[base_ai_usage] ([user_id], [occurred_at]);
  CREATE INDEX [idx_ai_usage_run_key] ON dbo.[base_ai_usage] ([run_key]);
END;
