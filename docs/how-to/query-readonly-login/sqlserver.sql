/*
  Read-only login for the assistant's SQL queries (query_readonly) — SQL Server.

  Run as an administrator of the server, in the data source's database.
  Replace the three values below, then put the login, password and allowed schemas in
  Data Sources -> edit the data source -> "Read-only access for the assistant", and press Test.

  The login gets SELECT on the allowed schemas only. It is denied every write, DDL and EXECUTE,
  and is not a member of any role that writes. GRANT SELECT ON SCHEMA also covers tables and
  views created in that schema later.
*/

DECLARE @login sysname = N'appendo_assistant_ro';            -- login name
DECLARE @password nvarchar(128) = N'CHANGE-ME-strong-password'; -- its password
DECLARE @schemas TABLE (name sysname);
INSERT INTO @schemas (name) VALUES (N'dbo');                  -- allowed schemas, one row each

DECLARE @sql nvarchar(max);

-- 1. Server login (SQL authentication; the assistant never uses Windows authentication).
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = @login)
BEGIN
  SET @sql = N'CREATE LOGIN ' + QUOTENAME(@login) + N' WITH PASSWORD = ' + QUOTENAME(@password, '''')
    + N', CHECK_POLICY = ON, DEFAULT_DATABASE = ' + QUOTENAME(DB_NAME()) + N';';
  EXEC (@sql);
END;

-- 2. Database user, no role memberships.
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = @login)
BEGIN
  SET @sql = N'CREATE USER ' + QUOTENAME(@login) + N' FOR LOGIN ' + QUOTENAME(@login) + N';';
  EXEC (@sql);
END;

-- 3. Read on the allowed schemas only.
DECLARE @schema sysname;
DECLARE schema_cursor CURSOR LOCAL FAST_FORWARD FOR SELECT name FROM @schemas;
OPEN schema_cursor;
FETCH NEXT FROM schema_cursor INTO @schema;
WHILE @@FETCH_STATUS = 0
BEGIN
  SET @sql = N'GRANT SELECT ON SCHEMA::' + QUOTENAME(@schema) + N' TO ' + QUOTENAME(@login) + N';'
    + N'DENY INSERT, UPDATE, DELETE, ALTER, EXECUTE, TAKE OWNERSHIP ON SCHEMA::' + QUOTENAME(@schema)
    + N' TO ' + QUOTENAME(@login) + N';';
  EXEC (@sql);
  FETCH NEXT FROM schema_cursor INTO @schema;
END;
CLOSE schema_cursor;
DEALLOCATE schema_cursor;

-- 4. Deny writes and DDL on the whole database, even through roles granted later.
SET @sql = N'DENY INSERT, UPDATE, DELETE, ALTER, EXECUTE, CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, '
  + N'CREATE FUNCTION, CREATE SCHEMA, ALTER ANY SCHEMA TO ' + QUOTENAME(@login) + N';';
EXEC (@sql);

-- Check: should list SELECT on the allowed schemas and nothing that writes.
SELECT
  dp.state_desc,
  dp.permission_name,
  dp.class_desc,
  SCHEMA_NAME(dp.major_id) AS schema_name
FROM sys.database_permissions AS dp
WHERE dp.grantee_principal_id = DATABASE_PRINCIPAL_ID(@login)
ORDER BY dp.state_desc, dp.permission_name;
