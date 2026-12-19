# Schema ownership — status

**Status:** **CLOSED** (dev-only operator, 2026-11-09)  
**Runbook:** [`schema-ownership-closeout.md`](./schema-ownership-closeout.md) · verify: `npm run schema:verify-vertical-gates`  
**Canonical commands:** [`docs/standards/data-model.md`](../../docs/standards/data-model.md) (Schema ownership)

No mandatory follow-up on this initiative unless a second environment is introduced or product program B4–B10 is explicitly started.

---

## Shipped on dev (complete)

| ID | Summary |
|----|---------|
| — | Schema ownership manifest · `schema:install-extensions` / `:vertical` · `schema:ownership-report` |
| — | Finance greenfield + ref compat · 16 payment procs · masoolin star recalc · deferred below/officials |
| — | Legacy import parity gates · pipeline Pascal compat · agg functions install fix |
| — | `npm run schema:verify-vertical-gates` · `vertical:verify-db-objects:tests` · `test:private-vertical-package` · `qa:private-vertical-list-routes` |
| B1 | ETL + `schema:install-extensions:vertical -- --force` — done on dev |
| B2 / B2b / B3 | Masoolin + payment + deferred finance — done on dev |
| **B11** | Electoral geo: two assignment paths (process vs direct); same-level multi-node OK; cross-level = drift; ETL skip (`verticalMemberAreaLimitsCrossLevelEtl`); `vertical:etl:purge-cross-level-area-limits` (removed: the ETL never deletes); probe `schema:area-limits-invariant` (cross-level only) — **operator closed** |

---

## Not in this initiative (do not track here)

| ID | Notes |
|----|--------|
| B4–B10 | Product program (FK, workflow, …) — [GitHub issues](https://github.com/mirshahreza/AppEndO/issues) |
| B12 | `vertical:gen-finance-procs` — regen payment/masoolin; patches in `verticalFinanceExportGreenfieldPatches.ts`; recalc hand file `vertical_db_procedures_finance_masoolin_stars_recalc.sqlserver.sql` |
| B2 optional | Legacy activity ETL (`VERTICAL_Nashatat`, …) only when `vertical_activities` empty; masoolin stars read greenfield first (`vertical_masoolin_activity_metric_count`) |
| M2–M4 | Maintenance (DDL consolidate, Postgres parity, Sequelize index) — low priority |

*B11 in private-vertical membership plans (approval dashboard stats) is a different ID — not schema-ownership B11.*
