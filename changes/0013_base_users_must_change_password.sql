-- 0013 base_users.must_change_password (#437)
-- requires: dbo.base_users
-- Set when the bootstrap admin gets a generated password or an admin resets a user's password.
-- While it is 1, the server lets the user reach only the change-password endpoint; a successful
-- change clears it. The owner granted Prisma for this one column (BaseUser.mustChangePassword).
-- Idempotent. Existing users keep 0, so nobody is forced to change a password by this change.

IF OBJECT_ID(N'dbo.base_users', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_users', N'must_change_password') IS NULL
  ALTER TABLE dbo.base_users ADD must_change_password BIT NOT NULL
    CONSTRAINT base_users_must_change_password_df DEFAULT ((0));
