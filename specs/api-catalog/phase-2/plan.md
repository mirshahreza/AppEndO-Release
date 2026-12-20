# API Catalog for EndO — Phase 2 Wave 1 Implementation Plan

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 2) |
| **Spec reference** | `specs/api-catalog/phase-2/spec.md` |
| **Status** | `Approved` |
| **Created** | 2026-12-10 |
| **Planner** | AI Agent |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |

---

## Plan Summary

No new runtime pieces. Wave 1 adds description files next to nine core route modules, one "not an operation" registry, two forbidden patterns, and a three-number coverage report, plus tests that hold descriptions to their real routes and a Persian/English search-quality test. One PR.

---

## 1. "Not an operation" registry

- `src/server/services/api-catalog/nonOperationRoutes.ts`:
  - `NON_OPERATION_REASONS = ['plumbing', 'stream', 'binary', 'sample', 'chat-excluded'] as const`.
  - `NON_OPERATION_ROUTES: ReadonlyArray<{ method; path; reason; note? }>` — exact Express shapes, or a path prefix for whole plumbing modules (`/api/boot`, `/api/sample-mock`).
  - `isNonOperationRoute(method, path)`.
- The registry never registers an operation on a non-operation route (registration throws), so a route cannot be both.

## 2. Forbidden list

- `forbiddenSurfaces.ts`: add `dev-toolbar` and the `core/server-functions/execute` path. Unit test: impersonation and the raw executor are forbidden; `find_operations` can never return them.

## 3. Coverage report and guard

- `scripts/ci/apiCatalogCoverage.ts`: a route is forbidden, described, not an operation, or undescribed. Prints the four counts.
- Guard test additions: every non-operation entry matches a live Express route (or prefix with at least one route); every reason is from the list; no route is both described and non-operation. The undescribed baseline is rewritten (it only shrinks).

## 4. Descriptions (one file per module, next to the routes)

| File | Module | Kind |
| --- | --- | --- |
| `roles.routes.descriptions.ts` (extend users file's roles part) | roles, role attributes, user attributes | sensitive |
| `scope-memberships.routes.descriptions.ts` | scope memberships | sensitive |
| `base-info.routes.descriptions.ts` | base info | write / destructive |
| `workflow-work-items.routes.descriptions.ts` | work items, saved filters, delegation rules | write |
| `personal-inbox.routes.descriptions.ts` | personal inbox | write |
| `notifications.routes.descriptions.ts` | notifications | write |
| `direct-messages.routes.descriptions.ts` | direct messages | write |
| `workflow-runtime.routes.descriptions.ts` | workflow runs | sensitive |
| `jobs-scheduler.routes.descriptions.ts` | jobs, scheduler | write / sensitive |
| `logs-record-events.routes.descriptions.ts` | logs, record events | read |

- Each input schema is taken from the route's handler: path params, query and body names, types, required fields, enums, limits.
- `ensureBuiltInOperationsRegistered` registers the new lists.
- Ids: `core.<area>.<action>` (e.g. `core.workItems.complete`, `core.inbox.reply`, `core.baseInfo.create`).

## 5. Translations

- `apiCatalog.ops.<id>.title` and `.examples` for every new operation in en (us `bundle.ts`), fa and ar (`{ir,iq}/locale-extensions-a.json`), written by hand; then `npm run codegen:culture-bundles`.
- Persian examples use the words users actually type (کارتابل، صندوق، اعلان، پیام، نقش، اطلاعات پایه، کار زمان‌بندی‌شده).

## 6. Tests

- `builtInOperations.test.ts` (extend): every operation's routes exist in Express; every input field has a description; risk is at least the default for its kind; every `lookupFor` names a registered read operation.
- `operationSearchQuality.test.ts` (new): ~40 prompts (fa and en) → expected operation id in the top 5.
- `nonOperationRoutes.test.ts` (new): reasons, live routes, no overlap.
- Forbidden list test (extend).
- SQL Server e2e (extend): the operation list contains wave-1 ids for an admin, and a non-admin does not see admin-only ones.

## 7. Verification

`npm run ci:local` (all six), browser check of Settings → API catalog on port 1006, PR with results table.

---

## Approval

| Role | Name | Date | Status |
| --- | --- | --- | --- |
| Product Owner | Operator | 2026-12-10 | `Approved` |
