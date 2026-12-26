# Control-plane baseline (SQL Server)

`0000_baseline.sql` creates every control-plane table (`base_*`: 127 tables)
as the current install paths build them. It is step 2 of the schema plan, in which `changes/*.sql` becomes
the only way to change the SQL Server schema.

**Not run by deploy yet.** The numbered-change runner reads only `changes/*.sql`, not this folder. On a fresh
database the baseline is complete. On an existing production database every `CREATE TABLE` is skipped, but an
index whose name differs there would still be added. So the file moves to `changes/0000_baseline.sql` only in
step 5, after it has been run on a restored copy of the production database.

`base_endo_proposal_outcomes` (#331 P1/P4) was added to both files from the generator's output on an e2e database of that
branch; only that table's statements were taken, and `sqlserver-baseline.ts check` on that database showed no other difference
apart from a vertical-product tuning index the interrupted run had not built yet.

## Used by control-plane init

`ensureControlPlaneInitialized` runs this file on an empty SQL Server database (no `base_*` table yet), in place of the
old Prisma push; then it creates any Sequelize-owned table still missing. A database built this way compares equal to
`0000_baseline.snapshot.json` (`sqlserver-baseline.ts check`). The file once declared `base_api_connections.family_id`
twice, which SQL Server refuses; the second declaration was removed.

## How it was made and checked

1. `npm run ci:local` built a database through the current paths (Prisma push, Sequelize sync, runtime
   patches, vertical-product install), boot included.
2. `MSSQL_DATABASE=<that database> npx tsx scripts/schema/sqlserver-baseline.ts generate` wrote the two files here.
3. `... sqlserver-baseline.ts verify` built a throwaway database from the baseline alone, ran it a second time
   (no-op), and compared its schema with the source: no differences.

Source database: `AppEndOCiLocal20261205053450E2e`, built from `main` at the time of #197, on SQL Server 2025
(`localhost\SQL2025`). Regenerated in #445 (Feedback tables moved to Sequelize) from
`AppEndOCiLocalFbBase131621`, built by the SQL Server e2e on that branch. Regenerated in #438 (one Feedback status, `base_app_feedback_votes`) from
`AppEndOCiLocal20261208153523E2e`. Regenerated in #321 (API catalog: `base_api_catalogs`, `base_api_operation_overrides`, `base_api_call_log`)
from `AppEndOCiLocal20261210181603E2e`. After #321 phase 5, the snapshot dropped `uq_api_connections_catalog_grantee_env`, which `0000_baseline.sql`
already drops, and the vertical-product index on `base_user_roles` is left out of the snapshot (`PACKAGE_OWNED_INDEXES`): the
vertical-product install adds it in the background after boot, so the e2e database has it or not depending on timing. #582 added `base_api_idempotency_keys` and `base_api_call_quotas` (Sequelize, `ensureApiCatalogTables`) to both
files by hand, from the model definitions; the release-time `sqlserver-baseline.ts check` confirms them against the e2e database.

`0000_baseline.snapshot.json` is the normalized schema. Check 5 of `ci:local` compares it with the database
the SQL Server e2e builds (`sqlserver-baseline.ts check`), so a schema change made outside `changes/` fails
the check until the baseline is regenerated in the same PR.

Several control-plane tables are created on first use rather than at boot. The e2e requests reach them,
which is why the e2e database is the source and the boot-only database of check 6 is not.

#688 (File Manager storage roots) added `base_file_manager_storage_roots` (Sequelize, created on first use, plus `changes/0014_base_file_manager_storage_roots.sql`) to both files: generated from `AppEndOCiLocal20261215135149E2e` (SQL Server e2e on `main` 3f51deea1), only that table's statements were taken into `0000_baseline.sql`; `sqlserver-baseline.ts check` on that database shows no differences.

Regenerated in full on 2026-12-23 (116 tables) from the SQL Server e2e database: DB Enrichment tables and run columns (`changes/0022`-`0028`),
`base_ai_*`, `base_files` and `base_verified_queries` were missing, so a new install had no `base_db_enrichment_runs.mode`, `stage`,
`resource_status_json` and `options_json`. `base_db_enrichment_knowledge` is gone (dropped by `0022`). `check` and `verify` show no differences.

#242 added `agent_key`, `agent_version` and `skill_id` to `base_ai_agent_runs` (`changes/0029`) in both files by hand; the release-time `sqlserver-baseline.ts check` confirms them.

#242 also added `base_ai_agent_overrides` (`changes/0030`) to both files by hand, the same way.

#243 added `base_ai_delegated_grants` (`changes/0031`) and `base_api_call_log.grant_id` (`changes/0032`) to both files by hand, the same way.

#203 added `base_ai_scheduled_actions` and `base_ai_scheduled_runs` (`changes/0033`), `base_ai_workflow_steps` (`changes/0034`), `base_documents` (`changes/0035`), `base_ai_agent_stops` (`changes/0036`), `base_ai_mcp_clients` (`changes/0037`) `base_api_call_log.mcp_client_id` (`changes/0038`) and `base_ai_scheduled_actions.calendar` (`changes/0039`) to both files by hand, the same way.

#327 added `base_auth_throttles`, `base_user_totp`, `base_user_recovery_codes`, `base_otp_challenges.attempt_count` and `base_users.token_version` (all `changes/0040`) to both files by hand, the same way.

#326 added `resolved_user_id` and `resolved_role_id` to `base_work_items` (`changes/0041`) and `scheduled_task_id` and `cron_slot` to
`base_jobs` (`changes/0042`) to both files by hand, the same way. `base_jobs.scheduled_task_id` has a case-sensitive collation, which the
snapshot does not record: keep it when the baseline is regenerated. `base_jobs.list_payload_json` (`changes/0043`) and the two indexes of
`changes/0044` came the same way, and so did the two unique indexes of `changes/0045`.

#111 removed `changes/0002`-`0004`: they indexed tables and columns only an installed package has, and that package
ships its own indexes in `db/install`. Their numbers stay unused. A database that already recorded them is not affected:
the runner compares checksums only for the files it ships.

## Regenerate

Only while the baseline is still outside `changes/`. Once it is in `changes/`, its checksum is recorded and it
must not change: later changes get their own numbered files.

## Changing the schema from now on

Production no longer runs Sequelize `sync({ alter: true })` (step 4, `controlPlaneSequelizeSyncOptions`).
`sync` still creates a missing table, but it does not change an existing one. So a schema change to an
existing control-plane table (a new column, a type change, an index) needs:

1. a numbered file `changes/NNNN_<what>.sql`, idempotent, with its `-- requires:` line, which deploy runs;
2. the baseline regenerated in the same PR, so check 5 of `ci:local` passes.

A brand-new table on a new model is still created by `sync` on first use, and it also goes into the
regenerated baseline. `APPENDO_SEQUELIZE_ALTER=1` turns `alter` back on in an emergency.
