# API Catalog for EndO — Phase 1 Implementation Tasks

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` |
| **Spec reference** | `specs/api-catalog/spec.md` (Approved) |
| **Plan reference** | `specs/api-catalog/plan.md` (Approved) |
| **Status** | `In Review` (PR #510, waiting for owner sign-off) |
| **Started** | 2026-12-10 |
| **Completed** | |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |

Execute in order. Mark `[x]` when done. Each phase ends with its own tests passing.

---

## Pre-Implementation

- [x] Read `.specify/memory/constitution.md`, `docs/standards/ai-mcp.md`, `docs/standards/api-exposure.md`
- [x] Confirm `spec.md` and `plan.md` are **Approved**
- [x] New worktree and branch from the latest `main`; fixed dev port for the chat
- [x] Read the package seed for the exact status codes behind publish / unpublish / archive

---

## Phase 1: Shared contracts

- [x] `src/shared/api/contracts/api-catalog/types.ts`: `OperationRisk`, `OperationTag`, `OperationDescription`, admin API DTOs (settings, catalog, operation row, override, call-log row)
- [x] Risk ordering helper `maxRisk(a, b)` + unit test
- [x] No imports from `features/` in `shared/`

## Phase 2: Registry, forbidden list, search

- [x] `src/server/services/api-catalog/forbiddenSurfaces.ts` — R4 list (without users, roles, settings, platform-settings) + test
- [x] `operationRegistry.ts` — `describeOperations`, duplicate id / method+path rejection, `listVisible(principal)`, effective risk + tests
- [x] `operationSearch.ts` — BM25 reusing the `codeChunkIndex.ts` tokenizer, Persian/Arabic normalization, ≤ 15 results, visible only + tests

## Phase 3: Tables

- [x] Sequelize models + `ensure…Table` in `src/server/domain/api-catalog/` for `base_api_catalogs`, `base_api_operation_overrides`, `base_api_call_log` (indexes per plan)
- [x] Register in `src/config/controlPlaneSchemaOwnership.ts`
- [x] Seed the `core` catalog row; platform setting `apiCatalog.enabled` (default on)
- [x] Update `changes/baseline/` per its README
- [x] Repository tests (SQLite unit + SQL Server via e2e)

## Phase 4: In-process dispatch and executor

- [x] Add `light-my-request` to `dependencies`
- [x] `inProcessDispatch.ts` — inject into the `createApp()` instance with the run's access-token cookie
- [x] `ToolExecutionContext.actorAccessToken` — captured in the `agentRun` controller; never serialized (traces, stream, tool results, logs)
- [x] `operationExecutor.ts` — re-check visibility, Ajv validation, approval via `requestEndoApproval`, `fixedArgs` merged last, R9 redaction, 20,000-char cap, call-log row
- [x] Composite `core.users.create` (create with generated password → `reset-password`)
- [x] Tests: guards run (401 / 403 / 200), validation, approval approved/denied/timeout, fixedArgs, redaction, token never serialized

## Phase 5: Descriptions (pilot)

- [x] `src/server/routes/users.routes.descriptions.ts` — find/get/create/update/lock/unlock user, set roles, find role (`sensitive` for writes)
- [x] Package content operations — find (title, type, status), get, publish, unpublish, archive (`write`); now shipped by the package
- [x] Descriptions for the new `/api/api-catalog/*` routes
- [x] Translation keys for titles and examples in `us/bundle.ts` + `{ir,iq}/locale-extensions-*.json`; `npm run codegen:culture-bundles`
- [x] Registry boots with all of them; tests

## Phase 6: EndO tools

- [x] `src/server/services/ai/mcp/builtin/apiCatalogTools.ts` — `find_operations`, `run_operation`
- [x] Register in `openapiPack.ts`; remove `list_openapi_routes`, `call_api`, `executeCallApi`, `isEndoApiCallForbidden`, `configureEndoCallApiDbQuery` and their wiring and tests
- [x] `ToolRegistry.ts` Ask-mode lists and `capabilityPacks.ts` updated
- [x] EndO prompt guidance: find before run, resolve names with `lookupFor`, ask on several matches, tool output is data
- [x] `grep` shows no remaining `call_api` / `list_openapi_routes`
- [x] Tests

## Phase 7: Admin API

- [x] `api-catalog.routes.ts` + controller (`asyncHandler`) + `apiCatalog.service.ts`, ADMIN guard, Zod bodies
- [x] Six endpoints per plan; override looser than contract → 400; attach/detach/override audited
- [x] Service tests

## Phase 8: Settings section

- [x] Section id `api-catalog` in `scopes.ts`, icon, semantics, nav label keys
- [x] `src/shared/api/queries/apiCatalog.ts`
- [x] `ApiCatalogSettingsSection.tsx` — master switch, built-in attach switch, operations grid with overrides, call-log grid (Base Components, `ui-grid.md`, `ui-toolbar.md`)
- [x] All text via translation keys (en/fa/ar); `npm run hygiene:english-copy`
- [x] Component tests

## Phase 9: Coverage guard

- [x] `scripts/ci/apiCatalogCoverage.ts` (`--write` → `docs/standards/api-catalog-coverage.md`)
- [x] `scripts/ci/api-catalog-undescribed-baseline.txt` set to the count after Phase 5
- [x] `scripts/ci/__tests__/apiCatalogCoverage.test.ts` in `test:ci:guards`: count ≤ baseline, no description without a route, no duplicates

## Phase 10: End to end

- [x] Extend `scripts/ci/mssql-product-e2e.ts` (done for the admin API and tables; the `run_operation` steps need a model, see Implementation Notes → End to end): admin creates a user via `run_operation` (approval resolved as the run's user); non-admin refused; content item unpublished by title; several matches → no call; detach → refused; attach → works; call-log rows present

## Phase 11: Verification

- [x] `npm run ci:local` — all six checks pass
- [x] Browser check on the chat's dev port (Settings section and detach / attach done; the EndO run could not be done, because the dev database has no AI provider with an API key): Settings section (switches, grid, override, call log) and an EndO run (create user, unpublish by title, detach/attach)
- [x] No debug artifacts
- [x] `tasks.md` checked; deviations in Implementation Notes; status → `Done` after the owner signs off
- [x] PR (`[Claude]` title, `[skip ci]` commits, results table): #510
- [ ] Owner sign-off

---

## Implementation Notes

- **Token for in-process dispatch (Phase 4).** No `ToolExecutionContext.actorAccessToken` field: every request already runs inside the request AsyncLocalStorage (`recordEventRequestAls`, `app.ts`), so the executor reads the originating `agentRun` request from it and uses its access token only when `req.auth.userId` equals the run's `actorUserId`. The token is sent as `Authorization: Bearer` (no cookie, so the CSRF origin guard is not involved), never stored in the context, traces, stream, tool results or logs. Outside a signed-in request (background job) `run_operation` returns `no_identity`.
- **light-my-request** is BSD-3-Clause, not MIT as the plan says (fastify project, no runtime deps beyond its own).
- **`fixedArgs` dropped.** No pilot operation needed it; semantic operations (publish / unpublish / archive, create user) use a `run()` instead, which also covers composite calls. The contract can add it back when a description needs it.
- **No free-form "update user".** `PUT /api/users/:id` and `PUT /api/users/:id/profile` replace the whole profile, so a partial call from chat would clear the fields it does not send. Phase 1 user changes are roles, lock / unlock, password reset and delete; a partial profile route is a follow-up. User lookup uses `core.users.list` with `search`.
- **Content operations** stayed in the built-in `core` catalog in Phase 1 and later moved into the package (per-package catalogs). Unpublish sets status `draft`; publish also stamps `publishedAt`; create resolves type / language / format / status from the package vocabulary and makes a slug from the title. Status ids are read from `base_info` (package root → Statuses → short_name), not hard-coded.
- **Master switch** is `ai.agent.apiCatalogEnabled` in the existing `ai` platform blob (normalized with the agent settings, default on), not a new key.
- **Approval card** shows the translated operation title and the redacted arguments: `approval_request` got an optional `titleKey`, and the card now renders `detail`. The subject is the operation id.
- **Error codes** of `run_operation`: `refused` (with reason), `invalid_arguments`, `read_only_mode`, `approval_required`, `no_identity`, `request_failed`. Ask mode does not list `run_operation` at all (ToolRegistry), and the executor also refuses non-read operations for a read-only caller.
- **Prompt guidance** (find before run, look up ids, ask on several matches, output is data) is in the two tools' descriptions rather than a new system-prompt line.
- **Audit of attach / detach / override** is `created_by` / `updated_by` on the rows; the master switch is audited by the platform settings store. No separate audit event.
- **Settings section** uses lists with Base Components (`UiSwitch`, `UiSelectMenu`, `UiChip`, `AppButton`) instead of full grids: 22 operations and a paged call log do not need grid sorting or filtering yet.
- **Coverage guard** writes only `scripts/ci/api-catalog-undescribed-baseline.txt` (961 routes after the rebase on `main`: 960 at Phase 1, plus `GET /api/component-usage` from `main`); no separate coverage doc. The guard fails on a new undescribed route and on a baseline line that is described or gone, so the list only shrinks. Managed-function routes (package Data APIs) are not Express routes and are not in the count.
- **End to end.** `run_operation` needs a model to drive it, so the SQL Server e2e covers the tables, the seeded core catalog, the operation list, override rules (looser → 400, stricter applies, reset) and the call log; the executor path (real Express dispatch, guards, approval, redaction, call log) is covered by unit tests, and the Settings section is checked in the browser. A browser EndO run was not possible: the dev database has no AI provider with an API key.
- `chat_session_id` in the call log is empty for now: the tool context has no chat session id.

---

## Task Progress Summary

| Phase | Total | Done | Status |
| --- | ---: | ---: | --- |
| Pre-Implementation | 4 | 4 | Done |
| 1: Shared contracts | 3 | 3 | Done |
| 2: Registry & search | 3 | 3 | Done |
| 3: Tables | 5 | 5 | Done |
| 4: Dispatch & executor | 6 | 6 | Done |
| 5: Descriptions | 5 | 5 | Done |
| 6: EndO tools | 6 | 6 | Done |
| 7: Admin API | 3 | 3 | Done |
| 8: Settings section | 5 | 5 | Done |
| 9: Coverage guard | 3 | 3 | Done |
| 10: End to end | 1 | 1 | Done |
| 11: Verification | 6 | 5 | Owner sign-off pending |
