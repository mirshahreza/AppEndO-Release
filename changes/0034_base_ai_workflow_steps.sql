-- #203 - agent steps of workflows: work a workflow gives to the assistant in the name of one user,
-- under that user's grant. One row per step occurrence, unique by the engine's invocation id, so
-- a restart never starts it twice. Deleting a user deletes their steps.
-- requires: dbo.base_users
IF OBJECT_ID(N'dbo.base_ai_workflow_steps', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_ai_workflow_steps] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [step_key] nvarchar(36) NOT NULL,
    [invocation_id] nvarchar(64) NOT NULL,
    [owner_user_id] bigint NOT NULL,
    [workflow_instance_id] bigint NOT NULL,
    [node_instance_id] bigint NOT NULL,
    [workflow_name] nvarchar(200) NOT NULL,
    [title] nvarchar(200) NOT NULL,
    [spec] nvarchar(max) NOT NULL,
    [subject_id] nvarchar(128) NOT NULL,
    [grant_key] nvarchar(36) NULL,
    [status] nvarchar(24) NOT NULL,
    [reason] nvarchar(64) NULL,
    [attempt] int NOT NULL CONSTRAINT [base_ai_workflow_steps_attempt_df] DEFAULT (1),
    [is_delivered] bit NOT NULL CONSTRAINT [base_ai_workflow_steps_is_delivered_df] DEFAULT (0),
    [not_before] datetimeoffset NOT NULL,
    [job_id] bigint NULL,
    [agent_run_id] nvarchar(36) NULL,
    [result_text] nvarchar(max) NULL,
    [outcome] nvarchar(64) NULL,
    [error] nvarchar(1000) NULL,
    [started_at] datetimeoffset NULL,
    [finished_at] datetimeoffset NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_workflow_steps_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_ai_workflow_steps_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_ai_workflow_steps_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_ai_workflow_steps_owner_user_id_fkey] FOREIGN KEY ([owner_user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_ai_workflow_steps_step_key] ON dbo.[base_ai_workflow_steps] ([step_key]);
  CREATE UNIQUE INDEX [uq_ai_workflow_steps_invocation] ON dbo.[base_ai_workflow_steps] ([invocation_id]);
  CREATE INDEX [idx_ai_workflow_steps_owner_status] ON dbo.[base_ai_workflow_steps] ([owner_user_id], [status]);
  CREATE INDEX [idx_ai_workflow_steps_status_not_before] ON dbo.[base_ai_workflow_steps] ([status], [not_before]);
END;
