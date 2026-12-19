-- Read-only login for the assistant's SQL queries (query_readonly) — PostgreSQL.
--
-- Run as a superuser or the database owner, connected to the data source's database.
-- Replace appendo_assistant_ro, the password, the database name and the schema list, then put the
-- login, password and allowed schemas in Data Sources -> edit the data source ->
-- "Read-only access for the assistant", and press Test.

CREATE ROLE appendo_assistant_ro
  LOGIN
  PASSWORD 'CHANGE-ME-strong-password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION
  CONNECTION LIMIT 10;

-- Every session of this role is read-only, and long queries stop on the server too.
ALTER ROLE appendo_assistant_ro SET default_transaction_read_only = on;
ALTER ROLE appendo_assistant_ro SET statement_timeout = '60s';

-- Nothing by default: take away what PUBLIC may have.
REVOKE ALL ON DATABASE "AppEnd" FROM appendo_assistant_ro;
GRANT CONNECT ON DATABASE "AppEnd" TO appendo_assistant_ro;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Repeat this block for each allowed schema (here: reporting).
GRANT USAGE ON SCHEMA reporting TO appendo_assistant_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO appendo_assistant_ro;
-- Tables created later in the schema (run as the role that creates them).
ALTER DEFAULT PRIVILEGES IN SCHEMA reporting GRANT SELECT ON TABLES TO appendo_assistant_ro;

-- Check: the role must not be able to write anywhere.
SELECT n.nspname AS schema_name,
       has_schema_privilege('appendo_assistant_ro', n.oid, 'USAGE') AS can_use,
       has_schema_privilege('appendo_assistant_ro', n.oid, 'CREATE') AS can_create,
       bool_or(has_table_privilege('appendo_assistant_ro', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')) AS can_write
FROM pg_namespace n
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relkind IN ('r', 'p')
WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
GROUP BY n.oid, n.nspname
ORDER BY n.nspname;
