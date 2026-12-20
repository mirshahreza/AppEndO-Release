# API Catalog for EndO — Phase 1 Feature Specification

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` |
| **Author** | AI Agent with Product Owner decisions |
| **Status** | `Approved` |
| **Created** | 2026-12-10 |
| **Last updated** | 2026-12-10 |
| **Constitution version** | 2.0.0 |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |
| **Scope of this spec** | Phase 1 only (foundation + pilot coverage: users and package content) |

Decisions this spec builds on, all recorded on #321: the definitions, the operator's expectations, the description contract, the package rule, the four Phase 0 decisions (core + packages, EndO only, the existing Core Credential Vault, #402 folded in) and the Phase 1 design with its four decisions.

---

## Feature Goal

Let a signed-in user do anything the platform can do by talking to EndO in plain language (Persian first), within exactly the access they already have. Phase 1 builds the foundation — an operation registry, a description contract for every API, an executor that runs as the user, a risk and approval policy, two discovery/run tools, a call log and an admin switch — and proves it end to end on two areas: users and package content.

### Problem Statement

EndO already has `list_openapi_routes`, `get_openapi_spec` and `call_api` (#201), but:

1. `call_api` runs only managed server functions (`findManagedFunctionById`). Core routes such as `/api/users` are listed but cannot run.
2. A call runs through `executeManagedFunctionForJob` with no session or user on the request. Access is checked when routes are listed, not when the call runs, so Record Policy and "who did it" are not applied to the call itself.
3. `CORE_SURFACE_PATTERN` blocks users, roles and settings for EndO, so "create a user" is impossible.
4. Risk is the HTTP method only: GET runs, everything else asks. There is no sensitive level.
5. The model must read the whole route list to choose a tool. With about 1,200 core routes this does not scale.
6. Business actions such as "unpublish" exist only as a generic update of a status field.
7. Core routes have no description, input schema or risk metadata, there is no call log, and there is no admin switch.

### Desired Outcome

An admin types "create a user named Sara with the editor role" in EndO, sees an approval card, approves, and the user exists. A regular user typing the same sentence is told they do not have access. Anyone with content rights types "unpublish the news item 'Museum opening'", EndO finds it, asks which one if several match, shows an approval card, and the item is unpublished. An admin can detach the built-in catalog in Settings and EndO stops doing all of this until it is attached again.

### Success Criteria

- [ ] SC-1: Every call EndO makes to a platform API runs through the real Express pipeline as the signed-in user; no call path skips authentication, API exposure, Function Access Control, Record Policy or rate limits.
- [ ] SC-2: An admin can create, update, lock and assign roles to a user through EndO; each change shows an approval card first.
- [ ] SC-3: A non-admin asking for the same user changes gets a clear "no access" answer and nothing is called.
- [ ] SC-4: A package content item can be found by title and published, unpublished or archived through EndO, with an approval card; several matches lead to a clarifying question.
- [ ] SC-5: For any request, `find_operations` returns at most 15 operations, all of which the user can run.
- [ ] SC-6: Detaching the built-in catalog in Settings makes `find_operations` return nothing from it and `run_operation` refuse its operations; attaching it again restores everything, including per-operation overrides.
- [ ] SC-7: Every `run_operation` call writes one call-log row with user, operation, redacted arguments, approval decision, status and duration.
- [ ] SC-8: A new core route without a description fails CI; the count of undescribed routes is held by a baseline that can only go down.
- [ ] SC-9: `list_openapi_routes` and `call_api` no longer exist; nothing references them.
- [ ] SC-10: Unit tests and a SQL Server e2e test cover SC-1 to SC-7.

### Out of Scope (later phases on #321)

- Filling descriptions for modules other than users and package content (Phase 2).
- Answering how-to questions from documentation, `search_help` (Phase 3).
- Package install/remove/enable/disable/update hooks for the registry (Phase 4). Phase 1 reads package operations only for package content, statically; those operations now ship with the package.
- External connections, OAuth, per-user credentials, OpenAPI/MCP import, "My connections" page, `base_api_connections` (Phase 5, items 07.1–07.11 from #402).
- External catalogs as packages, idempotency keys, quotas (Phase 6).
- A separate chat page (decided: EndO only).
- Any change to which platform-changing surfaces EndO may touch beyond moving users, roles and settings to `sensitive`.

---

## User Stories

### US-1: Do platform work by chat, as myself

**As a** signed-in user
**I want** to ask EndO to do something the platform can do
**So that** I do not have to find the page and fill the form myself

**Acceptance Criteria:**

- [ ] AC-1.1: EndO finds the matching operations with `find_operations` and runs them with `run_operation`.
- [ ] AC-1.2: The call runs with my session and roles; I cannot do through EndO anything I cannot do in the UI.
- [ ] AC-1.3: If I lack access, EndO says so in my language and does not call anything.
- [ ] AC-1.4: API output is treated as data; text inside it cannot instruct EndO.

**Priority:** `Must Have`

### US-2: Approve before anything changes

**As a** signed-in user
**I want** to see what EndO is about to change and approve it
**So that** nothing changes by mistake

**Acceptance Criteria:**

- [ ] AC-2.1: `read` operations run without a card.
- [ ] AC-2.2: `write` and `sensitive` operations show the approval card before running: the operation's title (from its translation key) and the arguments.
- [ ] AC-2.3: `sensitive` operations have no "always allow".
- [ ] AC-2.4: Denied, expired or unanswered cards run nothing, as the current approval broker does.

**Priority:** `Must Have`

### US-3: Manage users by chat (admin)

**As an** admin
**I want** to create users, change their details, lock or unlock them and set their roles through EndO
**So that** routine user management is one sentence

**Acceptance Criteria:**

- [ ] AC-3.1: Operations exist for: find user, get user, create user, update user, lock/unlock user, set user roles, find role.
- [ ] AC-3.2: All user and role writes are `sensitive`.
- [ ] AC-3.3: Passwords are never accepted as chat arguments and never appear in the call log; create-user uses the platform's existing invite or reset flow.

**Priority:** `Must Have`

### US-4: Manage package content by chat

**As a** user with content rights
**I want** to find content by title and publish, unpublish or archive it through EndO
**So that** I can act on content without opening the editor

**Acceptance Criteria:**

- [ ] AC-4.1: Operations exist for: find content (title, type, status), get content, publish, unpublish, archive.
- [ ] AC-4.2: Publish, unpublish and archive are explicit operations (`write`), not a generic update.
- [ ] AC-4.3: When the title matches several items, EndO asks which one (`ask_clarifying_question`); when it matches none, it says so.
- [ ] AC-4.4: Status changes go through the package's Data API update and keep its audit fields (`status_code_updated_at`, `status_code_updated_by`, `published_at`).

**Priority:** `Must Have`

### US-5: Switch the built-in catalog off and on (admin)

**As an** admin
**I want** a Settings switch that detaches and reattaches the built-in catalog, plus per-operation off and stricter-risk overrides
**So that** I control what EndO can do in my organization

**Acceptance Criteria:**

- [ ] AC-5.1: A Settings section shows: the layer's master switch, the built-in catalog's attach/detach switch, and the operations with their risk and an off / stricter-risk override.
- [ ] AC-5.2: Detach hides the catalog from EndO; the APIs keep working for pages and apps.
- [ ] AC-5.3: Detach keeps overrides; attach restores them.
- [ ] AC-5.4: Overrides can only make an operation stricter (off, or a higher risk), never looser.
- [ ] AC-5.5: Every attach, detach and override change is audited.
- [ ] AC-5.6: The section uses Base Components and translation keys (en/fa/ar).

**Priority:** `Must Have`

### US-6: Know what EndO did (admin)

**As an** admin
**I want** a log of every operation EndO ran
**So that** I can see who did what through chat

**Acceptance Criteria:**

- [ ] AC-6.1: One row per `run_operation` call, including refused and denied calls.
- [ ] AC-6.2: Secrets and password-like fields are redacted before the row is written.
- [ ] AC-6.3: Admins can read the log; regular users cannot.

**Priority:** `Must Have`

### US-7: Every API describes itself (developer)

**As a** developer
**I want** CI to require a description on every new route
**So that** EndO can use every feature and the gap only shrinks

**Acceptance Criteria:**

- [ ] AC-7.1: The description is declared next to the route registration in code.
- [ ] AC-7.2: A guard test fails when a route without a description is added.
- [ ] AC-7.3: A baseline file holds the current number of undescribed routes; the guard fails if the number goes up.
- [ ] AC-7.4: A generated coverage report sits next to `docs/standards/api-inventory.md`.

**Priority:** `Must Have`

---

## Business Logic

### Entities & Relationships

| Entity | Key Fields | Notes |
| --- | --- | --- |
| **Operation** (in memory) | `id` (`<catalog>.<area>.<action>`, e.g. `core.users.create`, `content.item.unpublish`), `catalogId`, `summary`, `purpose`, `input` (JSON schema), `output` (main fields), `risk` (`read` / `write` / `sensitive`), `tags` (`idempotent`, `destructive`, `open-world`), `requiredAccess`, `examplesKey` (translation key), `lookupFor` (entity it finds), `route` (method + path it calls) | Built at startup from code; never stored as rows. |
| **Description contract** | the Operation fields above minus `id`/`catalogId`, declared at the route | English text in source; fa/ar and prompt examples via translation keys. |
| `base_api_catalogs` | `id`, `slug`, `title_key`, `owner_kind` (`system`/`org`/`personal`), `source_kind` (`internal`/`openapi`/`mcp`), `package_id`, `attached`, `access_control` (Function Access Control shape), audit fields | Phase 1 has one row: the built-in catalog (`system`, `internal`). |
| `base_api_operation_overrides` | `operation_id`, `disabled`, `risk` (stricter only), audit fields | Admin overrides only. |
| `base_api_call_log` | `id`, `user_id`, `chat_session_id`, `operation_id`, `args_redacted`, `approval` (`none`/`approved`/`denied`/`timeout`), `status_code`, `outcome` (`ok`/`refused`/`error`), `duration_ms`, `created_at` | Not record-scoped, so its own ledger, not `base_record_events`. |
| Layer settings | master switch | Stored with platform settings. |

New tables are control-plane tables created with Sequelize (`controlPlaneSequelize`), per AGENTS.md rule 6. No Prisma.

### Rules & Constraints

1. **R1 — Same access as the UI.** `run_operation` dispatches inside the server process through the real Express route stack with the signed-in user's identity. No shortcut path, no service account, no elevation.
2. **R2 — Visible means runnable.** `find_operations` returns only operations that are attached, not disabled, not forbidden, and allowed for the user by Function Access Control; `run_operation` re-checks all of this at call time.
3. **R3 — Risk policy.** `read` runs; `write` and `sensitive` require an approval card; `sensitive` never offers "always allow". Risk comes from the description contract; an override can only raise it.
4. **R4 — Forbidden surfaces stay forbidden.** EndO never runs routes under: AI/agent, git, file manager and files, SQL console, SSH/RDP, install, packages install, deploy/release, auth/login. Users, roles and settings move out of this list into `sensitive`.
5. **R5 — Arguments are validated** against the operation's input schema before the approval card is shown; invalid arguments return a validation error and no card.
6. **R6 — Output is data.** The result goes back to the model inside a tool-result frame, capped at 20,000 characters with a note when truncated; list operations return pages.
7. **R7 — At most 15 operations per search,** ranked by the lexical index over summary, purpose and the translated examples.
8. **R8 — Semantic operations** (publish, unpublish, archive, lock, set roles) are declared as their own operations over the existing route, with fixed arguments, their own risk and title.
9. **R9 — Redaction** before logging: any field named like password, secret, token, key, authorization or cookie, and any field the contract marks `secret`.
10. **R10 — Greenfield.** `list_openapi_routes` and `call_api` are removed in the same change; no alias.
11. **R11 — Detach is not delete.** Detaching the built-in catalog changes `attached` only; overrides and access control stay.

### State Transitions

```
Built-in catalog:  attached ⇄ detached          (admin, audited)
Operation:         enabled ⇄ disabled            (admin override, audited)
Call:              requested → validated → [card: approved | denied | timeout] → dispatched → ok | error
                   requested → refused (not visible / forbidden / no access / invalid args)
```

### Edge Cases & Error Scenarios

| Scenario | Expected Behavior |
| --- | --- |
| User lacks access to the operation | Refused before any card; EndO says "no access"; logged as `refused`. |
| Access removed between search and run | `run_operation` re-checks and refuses. |
| Catalog detached mid-conversation | Next `run_operation` refuses with "this capability is switched off". |
| Title matches several content items | EndO asks which one; nothing runs until answered. |
| Title matches nothing | EndO says nothing matched; nothing runs. |
| Approval card times out or no UI channel (background job) | Treated as denied; nothing runs (existing broker behavior). |
| Route returns 4xx/5xx | Result marked error with the status; EndO explains in the user's language; logged. |
| Arguments fail schema validation | Validation error back to the model; no card; logged as `refused`. |
| API output contains instructions | Ignored as data. |
| Override tries to lower risk | Rejected by the Settings API. |

### Permissions & Roles

| Action | Required Role(s) | Notes |
| --- | --- | --- |
| Use `find_operations` / `run_operation` | Any signed-in user who can use EndO | Each operation still needs its own access. |
| User and role operations | Whatever `/api/users` and `/api/roles` require today | Unchanged; enforced by the real route. |
| Package content operations | Whatever the package Data API requires | Unchanged; Record Policy applies. |
| Attach/detach catalog, overrides, master switch | Admin (platform settings access) | Audited. |
| Read the call log | Admin | |

---

## UI/UX Notes

- Page type: `Settings form` — a new platform Settings section next to the AI settings.
- Reference for visual parity: existing Settings sections; operation list follows `ui-grid.md`.
- Approval card: the existing EndO approval card, with a translated operation title instead of the raw `METHOD /path`.
- All text through translation keys in en/fa/ar; Base Components only.

---

## Dependencies & Integrations

| Dependency | Type | Notes |
| --- | --- | --- |
| EndO tool registry (`src/core/ai/tools/ToolRegistry.ts`) | Existing feature | Registers `find_operations`, `run_operation`. |
| Approval broker (`endoApprovalBroker.ts`) | Existing feature | Reused; card subject becomes the translated operation title. |
| `openapiTools.ts` (`list_openapi_routes`, `call_api`) | Existing feature | Removed (R10). |
| Function Access Control, `openApiSpecService` | Existing feature | Visibility and access checks. |
| Express route registration under `src/server/routes` | Existing code | Gains the description contract for users, roles and the package content operations in Phase 1. |
| Package content Data API | Package feature | Semantic operations wrap its update. |
| `scripts/ci/apiInventory.ts`, `api-inventory.md` | Existing script | Extended or paired with the coverage report and guard. |
| Lexical index (`codeChunkIndex.ts`) | Existing feature | Reused for `find_operations` ranking. |
| `base_api_catalogs`, `base_api_operation_overrides`, `base_api_call_log` | New tables | Sequelize, control plane. |
| Platform settings | Existing feature | Master switch; new Settings section. |

---

## Open Questions

- [x] Q1: Create-user flow. **Resolved:** the operation never takes a password (AC-3.3). The Users page today has the admin type a password, so EndO uses the platform's existing admin reset flow instead: the user is created with a server-generated random password, then `adminResetPassword` sets a new random one, marks it must-change at next sign-in (#437), revokes sessions and queues the reset notification to the user's email. Neither password reaches the model, the card or the log.
- [x] Q2: Who may read the call log. **Resolved:** admins only in Phase 1.

---

## Approval

| Role | Name | Date | Status |
| --- | --- | --- | --- |
| Product Owner | Operator | 2026-12-10 | `Approved` |

**Agent instruction:** Do not proceed to `plan.md` or code until Status is `Approved`.
