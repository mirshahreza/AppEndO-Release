-- #327 — sign-in protection: failed-attempt counters shared by every node, a cap on wrong one-time
-- codes, and the tables of the second factor (TOTP and recovery codes).
-- `bucket_key` is an HMAC, so no user name or IP address is stored in the counters.
-- `secret_ref` names the TOTP secret in the credential vault; the secret itself is never here.
-- requires: dbo.base_users, dbo.base_otp_challenges
IF OBJECT_ID(N'dbo.base_auth_throttles', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_auth_throttles] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [bucket_kind] nvarchar(16) NOT NULL,
    [bucket_key] nvarchar(64) NOT NULL,
    [fail_count] int NOT NULL,
    [window_started_at] datetimeoffset NOT NULL,
    [last_failed_at] datetimeoffset NOT NULL,
    [blocked_until] datetimeoffset NULL,
    [expires_at] datetimeoffset NOT NULL,
    CONSTRAINT [base_auth_throttles_pkey] PRIMARY KEY ([id])
  );
  CREATE UNIQUE INDEX [uq_auth_throttles_bucket] ON dbo.[base_auth_throttles] ([bucket_kind], [bucket_key]);
  CREATE INDEX [idx_auth_throttles_expires_at] ON dbo.[base_auth_throttles] ([expires_at]);
END;

IF COL_LENGTH(N'dbo.base_otp_challenges', N'attempt_count') IS NULL
  ALTER TABLE dbo.[base_otp_challenges] ADD [attempt_count] int NOT NULL
    CONSTRAINT [base_otp_challenges_attempt_count_df] DEFAULT ((0));

IF COL_LENGTH(N'dbo.base_users', N'token_version') IS NULL
  ALTER TABLE dbo.[base_users] ADD [token_version] int NOT NULL
    CONSTRAINT [base_users_token_version_df] DEFAULT ((0));

IF OBJECT_ID(N'dbo.base_user_totp', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_user_totp] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [user_id] bigint NOT NULL,
    [secret_ref] nvarchar(128) NOT NULL,
    [confirmed_at] datetimeoffset NULL,
    [last_used_step] bigint NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_user_totp_created_at_df] DEFAULT (sysdatetimeoffset()),
    [updated_at] datetimeoffset NOT NULL CONSTRAINT [base_user_totp_updated_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_user_totp_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_user_totp_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_user_totp_user_id] ON dbo.[base_user_totp] ([user_id]);
END;

IF OBJECT_ID(N'dbo.base_user_recovery_codes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.[base_user_recovery_codes] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [user_id] bigint NOT NULL,
    [code_hash] nvarchar(64) NOT NULL,
    [used_at] datetimeoffset NULL,
    [created_at] datetimeoffset NOT NULL CONSTRAINT [base_user_recovery_codes_created_at_df] DEFAULT (sysdatetimeoffset()),
    CONSTRAINT [base_user_recovery_codes_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [base_user_recovery_codes_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES dbo.[base_users] ([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [uq_user_recovery_codes_user_code] ON dbo.[base_user_recovery_codes] ([user_id], [code_hash]);
END;

-- Accounts the old failed-login counter locked (it wrote the user's own id as `locked_by`) open once.
-- A lock set by an administrator stays.
UPDATE dbo.[base_users]
  SET [locked] = 0, [locked_at] = NULL, [locked_by] = NULL, [unlocked_at] = SYSUTCDATETIME(),
      [login_fail_count] = 0, [login_fail_last_at] = NULL
  WHERE [locked] <> 0 AND [locked_by] = [id];
