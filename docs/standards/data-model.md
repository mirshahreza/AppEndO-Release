# Data model conventions

> **Shard:** `data-model` · **Identity profile:** [`identity-profile.md`](./identity-profile.md)

## Core control-plane table naming
- Physical tables owned by AppEndO **core** (control plane) MUST use the `base_` prefix with `snake_case` names (e.g. `base_users`, `base_workflow_definitions`, `base_work_items`).
- **New** control-plane tables: Sequelize models on `controlPlaneSequelize` (`src/server/db/controlPlaneSequelize.ts`), physical names via `tableName` / `field`. Domain repositories in `src/server/domain/<context>/` own CRUD.
- Edge/user data sources and package runtime SQL use domain naming **without** `base_` unless the entity is explicitly a platform control-plane table.
- When adding a new core feature, ship a Sequelize `base_` table from day one — no unprefixed control-plane tables.

## No Prisma

The repository has no Prisma. The control plane moved to Sequelize area by area (approved 2026-12-17), and Prisma, `prisma/schema.prisma` and the generated client were removed. Do not add them back. Edge/Data API table I/O also uses Sequelize (`EdgeSequelizeFactory` / `DataApiExecutor`).

**IDs:** `data.control-plane.no-prisma`

## Control-plane table models

1. **Models.** Every control-plane table is a Sequelize model on `controlPlaneSequelize`. Tables created by control-plane init are built with `defineControlPlaneTableModel` (`src/server/db/controlPlaneTableModel.ts`) and listed in `CONTROL_PLANE_TABLE_MODELS` (`src/server/db/controlPlaneTableModels.ts`). Never call `sync()` on them. The column snapshot `scripts/ci/control-plane-model-columns.txt` records every column and its nullability; `npx tsx scripts/ci/control-plane-model-columns.ts --write` regenerates it, and check 4 of `ci:local` compares the models with a real database.
2. **One write path per table.** Every write to a table goes through its domain repository, seeds included.
3. **Values at the boundary.** SQL Server and PostgreSQL return BIGINT as strings and reject native `bigint` parameters. Pass ids through `toDbBigint` / `toDbBigintOrNull` and read them with `fromDbId` / `fromDbBigint` (`src/server/db/controlPlaneDbValues.ts`). Read dates with `fromDbDate`, because SQLite returns text.
4. **Upserts.** Use `updateOrCreateRow` (`src/server/db/controlPlaneTableModel.ts`). It looks the row up first, because MySQL reports 0 affected rows for an update that changes nothing.
5. **Case-insensitive search.** Use `containsInsensitive` (`src/server/db/controlPlaneTextFilters.ts`), which keeps the LIKE / ILIKE choice per dialect. The LIKE helpers match `%` and `_` literally.

Clearing a binary column (`profile_image_body`, `profile_image_body_xs`) writes a literal SQL `NULL`: Sequelize binds a plain `null` as NVARCHAR on SQL Server, which `varbinary(max)` refuses.

Workflow engine code passes a Sequelize `Transaction` as `Tx` (`workflowDbValues.ts`). Filters on a related table use a `literal` subquery inside `[Op.in]`, not a nested relation filter. Write binary columns as a `Buffer`.

### Creating the control-plane schema

`ensureControlPlaneInitialized` (`src/server/db/controlPlaneInit.ts`) creates the schema. With `ensureSchema` (the default; boot passes `ensureSchema: false`):

1. **SQL Server, empty database:** it runs `changes/baseline/0000_baseline.sql` (`controlPlaneBaseline.ts`; override the path with `APPENDO_DB_BASELINE`; a release ships it as `db/baseline/0000_baseline.sql`). A database that already has a `base_*` table is left alone.
2. **Every provider:** `ensureControlPlaneOwnedTables` (`controlPlaneOwnedTables.ts`) creates each table in `CONTROL_PLANE_TABLE_MODELS` that is missing, with the indexes and foreign keys listed in `controlPlaneTableConstraints.ts` (same names as the baseline). It never alters an existing table. On SQLite the foreign keys go inline in `CREATE TABLE`, because adding one later rebuilds the table.
3. Runtime patches and the reference seed. Raw SQL in the patches goes through `executeControlPlaneSql` / `queryControlPlaneSql` (`controlPlaneRawSql.ts`).

A new column or index on a table that already exists ships as a numbered `changes/*.sql` file, and the model, `controlPlaneTableConstraints.ts` and the column snapshot change in the same PR. `changes/` runs only on SQL Server: for PostgreSQL, MySQL and SQLite add the columns in a runtime patch with `addMissingColumns` (`controlPlaneOwnedTables.ts`; example `controlPlaneScheduleAssigneePatches.ts`) and raise `CONTROL_PLANE_RUNTIME_PATCHES_VERSION`. `controlPlaneOwnedTables.test.ts` builds the whole schema on SQLite and checks the listed indexes and foreign keys.

**IDs:** `data.control-plane.table-models`

## Audit fields
- Include `created_at`, `created_by`, `updated_at`, `updated_by` where appropriate.
- `_by` fields: nullable FK to `base_users(id)`; set from authenticated actor; `NULL` for system rows.

## Note vs description
- Human remarks: column/property `note`.
- Reserve `description` for product copy, manifest metadata, established domain semantics.

## Natural person vs legal entity (platform identity)
- Anyone who **logs in** is `base_users` + `base_user_profiles` (1:1).
- `person_type_code` (`100.2.1` Individual / `100.2.2` Company) is chosen at **create**, locked after create; conditional profile fields — not separate contact/account tables.
- Package domains (CRM, Commerce, …) extend with optional 1:1 tables on `user_id`; do not duplicate core identity columns.
- Full rules, field matrix, and CRM lessons: [`identity-profile.md`](./identity-profile.md).

## Latin slug identifiers
- Pattern: `/^[a-z0-9._-]+$/` (`LATIN_SLUG_RE` in `src/shared/lib/latinSlug.ts`).
- Use `sanitizeLatinSlugInput` / `validateLatinSlug` at boundaries.
- URL segments: `UrlSegmentSlugInput` with leading `/` outside the field.
- Platform Applications create forms default `enabled: true` (exception to enabled-gated default-off).

## Control-plane database provider

- SQL Server is the **default and recommended** control-plane database. PostgreSQL, MySQL, and SQLite remain supported choices on the install wizard. Coverage as of 2026-09-15: PostgreSQL and SQL Server human-tested; SQLite machine-tested; MySQL not tested.
- The provider is chosen **once** during setup. Boot, restart, `ensureRuntimeSettings`, and `ensureDataSourcesSettings` MUST NOT rewrite `database.provider`, `runtime.databaseProvider`, or the default data source type to a different engine — especially not a silent fallback to PostgreSQL / `pg-pool`.
- Corrupt `settings.json` must fail boot (or reuse the last good in-memory copy). Never treat parse failure as empty settings and stamp PostgreSQL defaults.

**IDs:** `data.control-plane.sqlserver-default`, `data.control-plane.provider-locked-after-setup`

## Reusable DB utilities
- General helpers/procedures: `zz_` prefix.
- Domain objects: standard domain naming.

## Schema ownership (layers)

Database objects have a **single canonical upgrade path** per layer. Server boot may still run idempotent `ensure*` helpers; operators and CI should prefer the commands below.

| Layer | Source of truth | Upgrade command |
|-------|-----------------|-----------------|
| Control-plane `base_*` models | `CONTROL_PLANE_TABLE_MODELS` (`src/server/db/controlPlaneTableModels.ts`) + `changes/*.sql` | control-plane init (boot / install), numbered changes |
| Sequelize feature `base_*` | `src/server/db/ensureControlPlaneFeatureTables.ts` | `npm run schema:install-extensions` |
| private-vertical core tables | `scripts/vertical-phase1/db/install/vertical_product_schema.sqlserver.sql` | `npm run schema:install-extensions:vertical` |
| private-vertical satellite DDL | `ensureVertical*Schema.ts` + matching `scripts/vertical-phase1/db/install/*.sql` | same |
| private-vertical procs/views | `ensureVerticalDbObjects` / `vertical_db_*.sqlserver.sql` | `npm run vertical:db-objects` (included in `--vertical` install) |
| Edge package tables | Package / Data Studio deploy | Package install |

Machine index: `src/config/controlPlaneSchemaOwnership.ts` · report: `npm run schema:ownership-report` · finance probe: `npm run schema:finance-parity-probe` · private-vertical ownership status (**closed on dev**): [`scripts/schema/schema-ownership-closeout.md`](../../scripts/schema/schema-ownership-closeout.md) · [`scripts/schema/schema-ownership-backlog.md`](../../scripts/schema/schema-ownership-backlog.md).

Embedded Feedback moved to Sequelize in #445: `base_app_feedback`, `base_app_feedback_messages`, `base_app_feedback_attachments` and `base_app_feedback_read_cursors` are created by `ensureFeedbackTables` (`src/server/domain/feedback/feedbackSequelizeModels.ts`) and read and written through `feedbackRepository`. Table, column and index names are unchanged. #438 replaced `review_decision` and `delivery_phase` with one `status` lifecycle (`changes/0011`, `changes/0012`) and added `base_app_feedback_votes`.

**IDs:** `data.control-plane.schema-ownership`

## Control-plane schema setup (do not drop unknown tables)

- Control-plane init only creates missing tables (`ensureControlPlaneOwnedTables`, `ensureControlPlaneFeatureTables`). It never drops or alters an existing table, so domain/package tables (`vertical_*`, `zz_*`, ETL maps) stay in place.
- The SQL Server baseline runs only on a database that has no `base_*` table.
- A change to an existing table ships as a numbered `changes/*.sql` file.
- Install-wizard **replace existing schema** remains an explicit wipe (`forceReset` / `resetAppDatabaseSchema`) and is not used for ordinary upgrades.

**IDs:** `data.control-plane.schema-sync.preserve-unknown-tables`

## Query surfaces on Edge studio-meta

List search/filter roles and named WHERE presets live on Edge studio-meta (`searchRole` / `filterRole` / `extensions.querySurfaces`), not on control-plane `base_*` tables. Contract: [`specs/data-model-query-surfaces/README.md`](../../specs/data-model-query-surfaces/README.md).

**IDs:** `data.core-table-prefix`, `data.control-plane.no-prisma`, `data.control-plane.table-models`, `data.note-field-naming`, `data.audit-*`, `data.db.utility-prefix`, `naming.latin-slug.identifier`, `data.control-plane.sqlserver-default`, `data.control-plane.provider-locked-after-setup`, `data.control-plane.schema-sync.preserve-unknown-tables`, `data.control-plane.schema-ownership`, `data-studio.query-surfaces`, `data-studio.column-search-filter-roles`.
