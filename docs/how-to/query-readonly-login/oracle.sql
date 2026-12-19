-- Read-only login for the assistant's SQL queries (query_readonly) — Oracle (12c or later).
--
-- In Oracle a schema is the user that owns the objects (for example REPORTING).
-- Run as a DBA. Replace the user, password and schema list, then put the login, password and
-- allowed schemas in Data Sources -> edit the data source -> "Read-only access for the assistant",
-- and press Test.

CREATE USER appendo_assistant_ro IDENTIFIED BY "CHANGE-ME-strong-password";
GRANT CREATE SESSION TO appendo_assistant_ro;
-- No other system privilege: no CREATE TABLE, no ANY privileges, no RESOURCE or DBA role.

-- Read every table and view of each allowed schema (READ does not allow SELECT ... FOR UPDATE).
-- Repeat with the owner of each allowed schema; objects created later need the grant again.
BEGIN
  FOR obj IN (
    SELECT object_name
    FROM all_objects
    WHERE owner = 'REPORTING' AND object_type IN ('TABLE', 'VIEW')
  ) LOOP
    EXECUTE IMMEDIATE 'GRANT READ ON "REPORTING"."' || obj.object_name || '" TO appendo_assistant_ro';
  END LOOP;
END;
/

-- Optional: stop long queries on the server too, with a profile.
-- CREATE PROFILE appendo_assistant_ro_profile LIMIT CPU_PER_CALL 6000 SESSIONS_PER_USER 10;
-- ALTER USER appendo_assistant_ro PROFILE appendo_assistant_ro_profile;

-- Check: only CREATE SESSION, and READ grants on the allowed schemas.
SELECT privilege FROM dba_sys_privs WHERE grantee = 'APPENDO_ASSISTANT_RO';
SELECT owner, privilege, COUNT(*) AS objects
FROM dba_tab_privs
WHERE grantee = 'APPENDO_ASSISTANT_RO'
GROUP BY owner, privilege;
