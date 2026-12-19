-- Read-only login for the assistant's SQL queries (query_readonly) — MySQL 8.
--
-- In MySQL a schema is a database: the allowed schemas are database names.
-- Run as an administrator. Replace the user, host, password and database names, then put the
-- login, password and allowed schemas in Data Sources -> edit the data source ->
-- "Read-only access for the assistant", and press Test.

CREATE USER 'appendo_assistant_ro'@'%'
  IDENTIFIED BY 'CHANGE-ME-strong-password'
  WITH MAX_USER_CONNECTIONS 10;

-- Repeat for each allowed schema (database). SELECT only: no INSERT, UPDATE, DELETE, CREATE,
-- DROP, ALTER, EXECUTE, FILE or global privileges.
GRANT SELECT, SHOW VIEW ON `reporting`.* TO 'appendo_assistant_ro'@'%';

-- Long queries stop on the server too (milliseconds; MySQL applies it to SELECT).
-- SET PERSIST max_execution_time = 60000;   -- server-wide; optional

FLUSH PRIVILEGES;

-- Check: should list USAGE and SELECT, SHOW VIEW only.
SHOW GRANTS FOR 'appendo_assistant_ro'@'%';
