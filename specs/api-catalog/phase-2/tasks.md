# API Catalog for EndO — Phase 2 Wave 1 Implementation Tasks

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 2) |
| **Spec reference** | `specs/api-catalog/phase-2/spec.md` |
| **Plan reference** | `specs/api-catalog/phase-2/plan.md` |
| **Status** | `In Progress` |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |

Execute in order. Mark `[x]` when done. The operation ids of each module are listed when its handlers have been read.

---

## Phase A: Registry pieces

- [x] `nonOperationRoutes.ts` with the five reasons; registration refuses a non-operation route
- [x] Forbidden list: `dev-toolbar`, `core/server-functions/execute`; test
- [x] Coverage script prints forbidden / described / not an operation / undescribed; guard checks reasons, live routes, no overlap

## Phase B: Plumbing

- [x] Mark `plumbing`, `sample`, `stream`, `binary` routes (boot, ready, slots, release-info, client diagnostics, sample-mock, counters, streams, downloads)

## Phase C: Descriptions (read each handler first)

- [x] Roles, role attributes, user attributes
- [x] Scope memberships
- [x] Base info
- [x] Work items, saved filters, delegation rules
- [x] Personal inbox
- [x] Notifications
- [x] Direct messages
- [x] Workflow runs
- [x] Jobs and scheduler
- [x] Logs and record events (read; changes are `chat-excluded`)

## Phase D: Translations

- [x] en / fa / ar title and examples for every new operation; `codegen:culture-bundles`

## Phase E: Tests

- [x] Built-in operations test: routes exist, fields described, risk floor, `lookupFor` valid
- [x] Search-quality test (fa and en prompts → top 5)
- [x] Non-operation test
- [x] SQL Server e2e: wave-1 ids listed for an admin, admin-only ones hidden from a non-admin

## Phase F: Verification

- [x] Undescribed baseline rewritten (shrinks)
- [x] `npm run ci:local` — all six checks pass
- [x] Browser check: Settings → API catalog lists the new operations (us and ir titles)
- [ ] PR (`[Claude]` title, `[skip ci]` commits, results table); owner sign-off

---

## Implementation Notes

**Result:** 91 new operations (113 with Phase 1). Coverage went from 844 undescribed routes to 811: every route of a wave-1 module is now an operation, marked "not an operation", or forbidden (`apiCatalogWave1.test.ts` checks this).

**Operations per module** (risk in brackets when not `read`):

- `core.roles`: create, update, delete, setAttribute (sensitive); getAttributes, list
- `core.users` (new in this wave): getAttributes; setAttribute (sensitive)
- `core.scopeMemberships`: list, history, listRoles, roleHistory; add, remove, addRole, removeRole (sensitive)
- `core.baseInfo`: tree, children, options, get; create, update, move, setActive, delete (write)
- `core.workItems`: inbox, get, history, comments, savedFilters, delegations; comment, claim, complete, forward, addToRun, deleteSavedFilter, delegate, deleteDelegation (write); reassign (sensitive)
- `core.inbox`: list, summary, read, folders; reply, forward, markUnread, markDone, moveToFolder, createFolder, renameFolder, deleteFolder (write)
- `core.notifications`: list, unreadCount, preferences, adminList, adminGet; markRead, markAllRead, setPreference, resetPreference (write)
- `core.messages`: recipients, thread, list; start, send, markRead (write)
- `core.workflows`: list (the lookup for start; the rest of that module is wave 2)
- `core.workflowRuns`: list, inspect, deadLetters, deadLetter, slaViolations; start, suspend, resume, cancel, retryStep, resolveDeadLetter (sensitive)
- `core.jobs`: list, get; cancel, retry (sensitive)
- `core.scheduler`: list, previewCron; updateTask, runNow, deleteTask (sensitive)
- `core.logs`: list, get
- `core.recordEvents`: list, get

**Deviations from the plan:**

1. `coreOperation(id, rest)` helper (`coreOperation.ts`) builds the id, catalog and translation keys of a core operation, so each description file does not repeat them.
2. `normalizeRouteShape` moved from `routeAccess.ts` to its own `routeShape.ts`, because the non-operation list and the coverage script need it without loading the OpenAPI service.
3. Also marked `plumbing`: `PATCH /api/users/:id/locked` (the UI toggle; chat uses `core.users.lock` / `unlock`), creating a saved inbox filter (a UI view setting), the designer test run of a draft revision (chat starts the published workflow), and the record-event link to its log row.
4. Also marked `chat-excluded`: queuing a job and adding a scheduled task (both run any server function by id, the reach of the raw executor), replacing the whole scheduler, EndO's own agent tasks, and a user's device fingerprints.
5. Read-then-write `run()`: base info update, role / user attribute set and scheduled task update read the record first, because their routes replace every field; workflow run control, step retry and dead-letter resolve read the record for its `stateVersion`.
6. `GET /api/workflows/definitions` was taken from wave 2 as `core.workflows.list`, so EndO can find the workflow to start.
7. The e2e checks that the wave-1 ids are listed for an admin. Hiding admin-only operations from a non-admin is decided by `find_operations` (route access, covered by the Phase 1 executor tests); there is no HTTP route for it, so the e2e does not check it.
