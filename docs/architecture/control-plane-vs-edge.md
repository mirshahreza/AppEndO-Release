# Control plane (Sequelize) vs edge (EdgeDbRouter)

Canonical rules: [`docs/standards/data-model.md`](../standards/data-model.md) (`data.control-plane.no-prisma`, `data.control-plane.table-models`).

AppEndO has **two data layers** with distinct responsibilities (constitution DB-01…DB-05, p-45).

## Control plane — `base_*` tables

| Concern | Implementation |
|---------|----------------|
| Tables | `base_users`, `base_roles`, `base_settings_*`, `base_info`, `base_workflow_*`, `base_work_items`, logs, jobs, AI session metadata, … |
| Access | **Sequelize** models on [`controlPlaneSequelize`](../../src/server/db/controlPlaneSequelize.ts), through domain repositories in `src/server/domain/<context>/` |
| Models | [`controlPlaneTableModels.ts`](../../src/server/db/controlPlaneTableModels.ts) (`CONTROL_PLANE_TABLE_MODELS`) plus the Sequelize feature tables in [`ensureControlPlaneFeatureTables.ts`](../../src/server/db/ensureControlPlaneFeatureTables.ts) |
| Settings | `settings.json` → `database.provider` · `database.url` |
| Bootstrap | `ensureControlPlaneInitialized()` in [`controlPlaneInit.ts`](../../src/server/db/controlPlaneInit.ts) |
| Schema | SQL Server: [`changes/baseline/0000_baseline.sql`](../../changes/baseline/0000_baseline.sql) on an empty database, then numbered `changes/*.sql`. Every provider: missing tables are created from the models with the indexes and foreign keys in [`controlPlaneTableConstraints.ts`](../../src/server/db/controlPlaneTableConstraints.ts) |

**Providers:** SQL Server (default), PostgreSQL, MySQL, SQLite.

**Install wizard coverage (p-52 closed 2026-09-15):**

| Provider | Wizard E2E |
|----------|------------|
| PostgreSQL | Human-tested (p-49) |
| SQL Server | Human-tested |
| SQLite | Machine-tested (3× `install:reset` → complete) |
| MySQL | Not tested |

**Not in control plane:** Oracle.

## Edge / runtime — user data sources

| Concern | Implementation |
|---------|----------------|
| Sources | `settings.json` → `dataSources[]` (created at install / admin UI) |
| Access | [`EdgeDbRouter`](../../src/core/database/EdgeDbRouter.ts) |
| Use cases | CRUD-Gen, edge scripts, package DB resources, designer runtime queries |
| Providers | PostgreSQL, MySQL, SQLite, SQL Server, **Oracle** |

MongoDB and Redis are **not supported** as data source types (decision 2026-09-03). Redis may still be used as a platform **cache** backend (`cache.driver: 'redis'`, unrelated to Data Sources / EdgeDbRouter).

## Rules

1. **Never** route `base_*` through EdgeDbRouter (DB-05).
2. **Greenfield only** for multi-DB control plane — no runtime migration from legacy PG-only installs.
3. PL/pgSQL helpers (`zz_calculate_hid`, `zz_insert_base_info_node`) are **deprecated** — logic lives in [`baseInfoHid.ts`](../../src/server/domain/base-info/baseInfoHid.ts).
4. The install wizard writes `database.provider` + `database.url` for all four providers (PRM-5). Schema + seed use `ensureControlPlaneInitialized` (PRM-4).

## Schema upgrades

Control-plane init only creates missing tables; it never drops or alters an existing one, so domain/package tables on customer instances stay in place. A change to an existing table ships as a numbered `changes/*.sql` file.
