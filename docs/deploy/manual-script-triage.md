# Manual private-vertical scripts — triage, final state

> **Issue #200:** `release:push-appendo-private-vertical*` and `release:db-changes` (publish 3 / publish 8) were removed. Use `npm run appendo -- release private-vertical prod` — see [`docs/release/appendo-release.md`](../release/appendo-release.md).

Publish 3 never needs any of these commands. Each command below is in one of four states:

- **kept** — dev, verify, or pack. Not a post-deploy step.
- **converted** — now runs inside publish 8 (`npm run release:db-changes`) or ships in the built artifact. Nobody runs it by hand after a deploy.
- **ETL** — kept as scripts. Runs **only** through the ETL option of publish 8.
- **removed** — deleted from the repo.

## ETL runs only through publish 8

Every run of publish 8 asks once:

```text
اسکریپت‌های ETL اجرا بشن؟ (y/N)
```

- The default is **no**. Only `y` / `yes` (or `بله`) runs ETL.
- `npm run release:db-changes -- --etl` runs ETL without asking. `-- --no-etl` skips it without asking. Passing both is an error.
- Non-interactive runs and CI (`CI` set) never ask and skip ETL unless `--etl` is passed.
- When ETL is chosen, the target is checked **before** any database change: the control-plane database must be `AppEndOVerticalProduct` and must not be the legacy server. Otherwise publish 8 stops and nothing is applied.
- ETL runs after the numbered changes, culture keys and converted installers. It runs `vertical:etl:sync-changes`, the hash sync: nakhebin, members, notes, institutes, files, security profiles, courses and activities (each legacy row hashed; only new or changed rows written; the target is made exactly like legacy: in every table synced from legacy, a row legacy does not have is deleted, whether legacy deleted it or only the new system ever had it (both listed apart in the report); a row in a table with no legacy counterpart that points at a row to delete blocks that delete as CRITICAL and is listed, never cascaded; a failed, empty or partial legacy read deletes nothing; more deletions than the limit stop the sync until `--confirm-mass-delete`; `--skip-deletes` is a dry run; a username collision is a CRITICAL error and the sync exits non-zero), then the domain sections (change history, targhin, geo responsibility, usernames), each only when its legacy data changed.
- The first hash sync on a database the old ETL filled stops with a clear message and writes nothing. Run `npm run vertical:etl:sync-changes -- --init-baseline` once by hand (it adopts the existing rows; where they differ, legacy wins — add `--baseline-keep-target` to keep the current values instead), then publish 8 can run ETL.
- The first failing step stops publish 8 with a message that names the step. Steps after it do not run.
- The ETL makes the tables it syncs from legacy exactly like legacy: a row legacy does not have is deleted (including rows only the new system created); tables with no legacy counterpart are never deleted from. The reset, replace, clear, purge and rollback commands that deleted data were removed (`vertical:etl:reset-import`, `vertical:etl:geo:replace`, `vertical:etl:geo:rollback`, `vertical:etl:finance-payment:replace`, `vertical:etl:purge-cross-level-area-limits`); their old flags are refused with a clear message.
- Full imports and backfills are never part of publish 8. They stay as scripts for the owner to run by hand.

ETL reads legacy MembersV2 and writes only to `AppEndOVerticalProduct`. ETL never runs inside the web app or during boot. The web app never connects to MembersV2: `noRuntimeLegacyMembersV2Connection.test.ts` guards that.

Every legacy connection comes from `scripts/vertical-etl/legacyConn.ts`. The config forces `ApplicationIntent=ReadOnly`. It also installs a connection guard (`beforeConnect`) that refuses, before anything is sent, any SQL that writes (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `TRUNCATE`, `DROP`, `ALTER`, `CREATE`, `EXEC`, `SELECT … INTO`, …), every stored procedure call and every bulk load. `scripts/vertical-etl/__tests__/legacyReadOnly.test.ts` proves the guard. It also checks that no script builds a legacy connection without the guard.

## Kept

- `private-vertical:pack`, `private-vertical:verify`, `private-vertical:audit`, `private-vertical:registry-snapshot`, `private-vertical:verify-reinstall-parity`
- `vertical:audit-db-coverage`, `vertical:scan-inline-sql`, `vertical:verify-db-objects`, `vertical:verify-db-objects:tests`
- `vertical:gen-nomination-procs`, `vertical:gen-finance-procs` (generators, not deploy)
- `test:private-vertical-package`, `test:vertical-member-face-caption`, `qa:private-vertical-list-routes`
- Dev bundle watchers stay local and are not deploy steps: `private-vertical:watch-dossier-view-bundle`, `private-vertical:refresh-dossier-view-bundle`, `private-vertical:refresh-package-ui-bundles`, `private-vertical:refresh-meetings-bundle`

## Converted

Publish 8 runs these in this order, on the control-plane database only (`scripts/release-cut/run-publish-8.ts`, `publish8ConvertSteps.ts`):

1. Pending `changes/*.sql` numbered changes, with checksums recorded in `dbo.appendo_numbered_changes`. `changes/0001_base_app_feedback_review_columns.sql` is the first one (the four review columns added by hand on prod).
2. Repo culture keys (`installVerticalCultureKeys`). This replaces `npx tsx scripts/seed/persist-vertical-culture-keys.ts`. Admin overrides are kept.
3. `schema:install-extensions`, `schema:install-extensions:vertical`
4. `vertical:db-objects`
5. `vertical:phase1`, `vertical:phase2`, `vertical:phase3` and the portal installers: `vertical:member-lists`, `vertical:org-membership-transfer`, `vertical:member-dossier-routes`, `vertical:geo-responsibility`, `vertical:geo-responsibility:schema`, `vertical:courses-activities:schema`, `vertical:courses-activities:portal`, `vertical:finance-wave:portal`, `vertical:targhin-requests:portal`, `vertical:phone-requests:portal`, `vertical:message-audit:portal`, `vertical:business-rules:portal`, `vertical:business-rules:seed`, `vertical:legacy-parity:portal`, `vertical:legacy-parity:nav`
6. `vertical:reorder-members-columns`, `vertical:sync-member-file-rows`, `vertical:apply-chief-masool`, `vertical:phase1:repair-associations`, `vertical:member-view`, `vertical:geo-rename`
7. `npx tsx scripts/seed/persist-core-base-info-iq-titles.ts`

The convert list refuses any name with `etl`, `rollback` or `legacy-members`.

`private-vertical:install`, `private-vertical:repair-ui-routes` and `private-vertical:migrate-page-modules` are no longer deploy steps. Package install ships as the precompiled `packages-storage-overlay/` that the copy-only deploy copies (`docs/deploy/private-vertical-copy-only-deploy.md`). The scripts stay for dev and clone provisioning.

## ETL (kept, run only through publish 8)

These stay in `package.json` and `scripts/vertical-etl/`. Publish 8 runs only `vertical:etl:sync-changes`. The owner runs the others by hand. None of them run during publish 3 or boot.

- `vertical:etl:geo`, `vertical:etl:vocab`, `vertical:etl:institute-character-vocab`, `vertical:etl:backfill-institute-character`
- `vertical:etl:sample`, `vertical:etl:sample-satellites`, `vertical:etl:sync-membership-queue-files`, `vertical:etl:migrate-member-institutes`, `vertical:etl:backfill-member-institutes`
- `vertical:etl:backfill-nakhebin-phones`, `vertical:etl:backfill-registration-channel`, `vertical:etl:backfill-member-notes-from-legacy`, `vertical:etl:backfill-rejected-local-decision-notes`
- `vertical:etl:backfill-member-education-job`, `vertical:etl:backfill-nakhebin-link-type`
- `vertical:etl:full`, `vertical:etl:fast-full`, `vertical:etl:enrichment`, `vertical:etl:all`
- `vertical:etl:sync-new-members`, `vertical:etl:sync-changed-members` (now the members section of the hash sync), `vertical:etl:sync-changes` (the one publish 8 runs)
- `vertical:etl:repair-usernames`, `vertical:etl:repair-individual-profiles`, `vertical:etl:repair-nakhebin-fks`, `vertical:etl:repair-family-code`, `vertical:etl:repair-registration-state`
- `vertical:etl:targhin-history`, `vertical:etl:targhin-created-by`, `vertical:etl:targhin-requester-members`, `vertical:etl:targhin-final-by-legacy`, `vertical:etl:targhin-nego-notes`
- `vertical:etl:courses-activities`, `vertical:etl:courses-activities-file-blobs`, `vertical:etl:courses-activities-selfie-blobs`, `vertical:etl:courses-activities-vocab`
- `vertical:etl:geo-responsibility`, `vertical:etl:geo-responsibility-nominations`, `vertical:etl:geo-responsibility-patch-history` and its `:legacy` / `:studio` variants
- `vertical:etl:legacy-edge-parity`, `vertical:etl:finance-payment`, `vertical:etl:sync-social-screen-months`
- `vertical:etl:probe-candidate-pipeline`, `vertical:etl:probe-gap-report`, `vertical:etl:mirror-pipeline-reference`, `vertical:etl:reconcile-area-limits` (report only)
- `vertical:etl:backfill-member-pipeline-columns`, `vertical:etl:sync-member-userid`, `vertical:etl:change-history`, `vertical:etl:change-history:parallel`
- `vertical:etl:benchmark-dossier-page`, `vertical:etl:backfill-dossier-record-events`, `vertical:etl:backfill-dossier-record-gaps`, `vertical:etl:backfill-geo-patch-record-events`
- `vertical:etl:run-dossier-backfill-chain`, `vertical:etl:run-dossier-backfill-until-done`, `vertical:etl:record-events-fast`
- `vertical:etl:record-events-indexes:drop`, `vertical:etl:record-events-indexes:rebuild`
- `vertical:etl:backfill-dossier-record-events:fast`, `vertical:etl:backfill-dossier-record-gaps:fast`, `vertical:etl:run-dossier-backfill-chain:fast`
- `vertical:etl:patch-phone-dossier-request-notes`, `vertical:etl:platform-users`, `vertical:etl:roles`, `vertical:etl:role-action-grants`
- `vertical:parity:finance-wave`, `private-vertical:test:legacy-edge-parity`

## Removed

Rollback (fix forward; there is no rollback path):

- `vertical:phase1:rollback`, `vertical:phase2:rollback`, `vertical:phase3:rollback`: the npm commands and the `--rollback` code in `install-vertical-phase1.ts`, `install-vertical-phase2.ts` and `install-vertical-phase3.ts`
- `private-vertical:rollback`, `private-vertical:rollback:run-db`: the npm commands and `scripts/private-vertical-pack/rollback-private-vertical-package.ts`

The in-app ETL console is no longer in production or in the menus:

- `vertical:etl-console:portal` and `scripts/vertical-phase3/install-vertical-etl-console-portal.ts`
- The page `src/features/vertical-etl-console/`, the `/api/vertical-product/etl-console/*` routes, `verticalEtlConsole.service.ts`, the client queries, and its nav item, page module and route binding (130) in the registry snapshot.
- Servers already deployed still have the old route binding and page module files in `workspace/platform-registry`, because the deploy copies the snapshot without deleting anything. Boot deletes them: `retireVerticalProductPlatformRegistryPages()` in `verticalProductPlatformRegistry.service.ts`.
- The date-watermark sync is gone with the console: `vertical:etl:verify-console` and `_verify-etl-console-steps.ts`, `verticalEtlConsoleCatalog.ts`, `verticalEtlIncremental.ts`, `verticalEtlSyncEnv.ts`, `verticalEtlSyncChanges.ts`, `verticalEtlSyncStateSummary.ts`, `verticalEtlSyncPlan.service.ts`, the `etlConsole` contract, and the `packages-storage/vertical-etl-sync-state.json` state file (`verticalEtlSyncState.ts`). Sync state now lives in AppEndOVerticalProduct (`dbo.vertical_etl_sync_table`, `dbo.vertical_etl_sync_row`, from `changes/0005`).

## Open for the owner

- `crm:*:rollback` scripts are outside private-vertical and outside this triage. They were not touched.
