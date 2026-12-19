# Read-only login for the assistant's SQL queries

The assistant's `query_readonly` tool runs SQL only with a **separate read-only login** that an
admin sets on each data source. Without it the tool refuses for that data source; it never falls
back to the data source's main login. (Issue #31, decision 15.)

## Set it up

1. Run the script for the database engine, as an administrator of that database:
   - SQL Server: [`sqlserver.sql`](sqlserver.sql)
   - PostgreSQL: [`postgresql.sql`](postgresql.sql)
   - MySQL 8: [`mysql.sql`](mysql.sql)
   - Oracle 12c+: [`oracle.sql`](oracle.sql)

   Each script creates a login that can read the allowed schemas and nothing else.
2. In Studio, open **Data Sources**, edit the data source, and fill in
   **Read-only access for the assistant**: the login, its password and the allowed schemas
   (comma-separated). The default data source (the platform database) has the same section.
3. Press **Test read-only login**. It connects with that login and asks the database what the
   login may do (permission queries only, nothing is written). It must say the login cannot
   write. Then save the data source.

## What the assistant gets

- Only one `SELECT` or `WITH … SELECT` statement per call.
- Names in `FROM`, `JOIN` and `APPLY` that point to a schema outside the allowed list, another
  database or another server are refused before the query runs. This check is best effort: the
  database login is the real boundary.
- A statement timeout (Settings → AI → Agent context preferences, default 30 s) and a row limit
  (default 500) written into the SQL itself (`TOP` on SQL Server, `LIMIT` on PostgreSQL and MySQL,
  `ROWNUM` on Oracle), so the database never returns more than the limit plus one row; the result
  says `truncated: true` when more rows exist.
