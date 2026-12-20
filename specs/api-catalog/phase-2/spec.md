# API Catalog for EndO — Phase 2 Wave 1 Feature Specification

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 2) |
| **Author** | AI Agent with Product Owner decisions |
| **Status** | `Approved` |
| **Created** | 2026-12-10 |
| **Last updated** | 2026-12-10 |
| **Constitution version** | 2.0.0 |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |
| **Builds on** | `specs/api-catalog/` (Phase 1, merged in #510) |
| **Scope of this spec** | Phase 2, wave 1: descriptions for the everyday core modules, and an explicit "not an operation" list |

---

## Feature Goal

Phase 1 built the catalog and described 22 operations (users, roles list, API catalog admin, package content). Phase 2 fills descriptions module by module so that EndO can do, by chat, what a user does every day in the core platform, and the undescribed-route baseline comes down. Phase 0 decided this order: **fill module by module with the coverage report; the baseline only goes down.**

### Problem Statement

1. 961 Express routes have no description, so EndO cannot find or run them.
2. One PR for all of them is not realistic: every operation needs a correct input schema (read from its handler), a risk level, and an en/fa/ar title and prompt examples written by hand.
3. Part of the 961 are not operations at all: boot, health and diagnostics plumbing, sample/mock routes, live streams, file downloads, counters the shell polls. Today they sit in the same baseline as real work, so the number does not say how much is really left.
4. Some routes that must never run from chat are not on the forbidden list, for example `POST /api/dev-toolbar/impersonate` (signing in as another user). It cannot run today only because it is undescribed.

### Desired Outcome

A user types "what's in my work inbox?", "approve the leave request from Ali", "reply to the last message in my inbox", "mark all notifications as read", "send Sara a message: the report is ready", and EndO does it. An admin types "create an Editors role", "add a 'Tehran' child under Cities in base info", "retry the failed export job", "run the nightly cleanup task now", "show today's errors in the log", and EndO does it, with an approval card for every change.

### Success Criteria

- [ ] SC-1: Wave 1 modules (§ Scope) are described: every route of those modules is either an operation, on the "not an operation" list with a reason, or forbidden. None is left undescribed.
- [ ] SC-2: Every wave-1 operation has a correct input schema (every field described), a risk level, and en/fa/ar title and prompt examples.
- [ ] SC-3: Each "not an operation" route has one reason from a fixed list, is never shown to EndO, and counts as covered by the guard.
- [ ] SC-4: The coverage report prints three numbers — described, not an operation, undescribed — and the undescribed baseline goes down by at least the wave-1 routes plus the plumbing routes.
- [ ] SC-5: Impersonation and the raw server-function executor are on the forbidden list.
- [ ] SC-6: A search-quality test: a fixed set of Persian and English prompts, each expected to return its operation in the top 5 of `find_operations`, passes.
- [ ] SC-7: Every wave-1 operation is checked by a test: its routes exist in Express, it is visible only to users whose route access allows it, and its risk is at least the default for its kind (§ Rules).

### Scope — wave 1 modules

| Group | Routes | What EndO can do |
| --- | --- | --- |
| Roles and access | `/api/roles`, user and role attributes, `/api/scope-memberships` | create, rename and delete roles; read and set user and role attributes; add and remove scope memberships |
| Base info | `/api/base-info` | read the tree, children and options; create, edit, move, turn on or off, delete an item |
| Work items | `/api/workflow-work-items`, saved filters, delegation rules | my work inbox, an item and its transitions, comment, claim, complete (approve / reject / any transition), forward, reassign |
| Personal inbox | `/api/personal-inbox` | list and summary, read an item, reply, forward, move to a folder, mark unread, manage folders |
| Notifications | `/api/notifications` | list, unread count, mark one or all as read, read and change preferences |
| Direct messages | `/api/direct-messages` | find a recipient, list threads and messages, start a thread, send, mark read |
| Workflow runs | `/api/workflow-runtime` | list and inspect runs, start a workflow, suspend, resume, cancel, list and resolve dead letters, retry a node, SLA violations |
| Background work | `/api/jobs`, `/api/scheduler` | list, read, retry and cancel jobs; list scheduled tasks, create, edit, delete, run now, preview a cron expression |
| Logs and record events (read) | `/api/logs`, `/api/record-events` | read the log and record events of a record |

About 80 operations; the exact list is in `tasks.md`.

### Out of Scope

- Wave 2 (next PR): feedback, workbooks, record policy, settings, data sources, Data API, dashboards, API Talk, HTTP connections, platform, end-user AI assist, profile, component designer.
- Wave 3: vertical-product and vertical-product-alt routes (`/api/vertical`, `/api/optional-product`, 406 routes) — they belong to the product and may get their own catalog with Phase 4.
- A partial "update user profile" route (Phase 1 note); still a separate follow-up.
- Phase 3 (`search_help`), Phase 4 (package hooks), Phases 5–6 (external connections).
- No change to the executor, the tools, the tables or the Settings section beyond showing more operations.

---

## User Stories

### US-1: Do my daily work by chat

**As a** signed-in user **I want to** read and act on my work items, inbox, notifications and messages by chat **so that** I do not have to open each screen.

- AC-1.1: "What's in my inbox / work inbox?" lists my items, newest first, with the fields the screen shows.
- AC-1.2: Completing, forwarding, reassigning or commenting on a work item, replying to or forwarding an inbox item, and sending a message each show an approval card first.
- AC-1.3: I only ever see and act on my own items; the operation calls the same route as the screen, so the same access rules apply.
- AC-1.4: When a name or title matches several items, EndO asks which one instead of guessing.

### US-2: Administer roles, base info and background work by chat (admin)

- AC-2.1: Role, attribute and scope-membership changes are `sensitive` and always show an approval card.
- AC-2.2: Base info and scheduler changes are `write`; deletes are tagged `destructive`.
- AC-2.3: A user without access to the route gets "no access" and nothing is called.

### US-3: Know what is left (developer)

- AC-3.1: `npx tsx scripts/ci/apiCatalogCoverage.ts` prints described / not an operation / undescribed.
- AC-3.2: A route can be marked "not an operation" only with a reason from the fixed list; the guard fails on an unknown reason or on a marked route that no longer exists.

---

## Business Logic

### "Not an operation" reasons

| Reason | Meaning | Examples |
| --- | --- | --- |
| `plumbing` | used by the app shell itself, not a user action | `/api/boot`, `/api/ready`, `/api/slots`, `/api/release-info`, `/api/client-diagnostics`, unseen / bell-seen counters |
| `stream` | a live stream (SSE) | `GET /api/jobs/stream` |
| `binary` | a file download or upload | attachments, avatars, exports |
| `sample` | demo / mock data for the designer | `/api/sample-mock` |
| `chat-excluded` | a real action that must not be run from chat | erase record events, legal holds, delete logs, change log config |

A forbidden surface (Phase 1 list) is never listed at all. `chat-excluded` is for single routes inside an otherwise allowed module.

### Rules & Constraints

- Descriptions live next to their routes (`<module>.routes.descriptions.ts`), as in Phase 1. "Not an operation" entries live in one file, `nonOperationRoutes.ts`, each with its reason.
- Default risk: reading is `read`; acting on my own items (work items, inbox, notifications, messages) is `write`; roles, attributes, scope memberships, scheduler tasks and workflow run control are `sensitive`; deletes carry the `destructive` tag.
- An operation's input schema is read from the route's handler and validators, not guessed. Path parameters, query and body are flattened into one object, as in Phase 1.
- Lookups: every operation that needs an id names the operation that finds it (`lookupFor`), so EndO finds before it changes.
- Forbidden list additions: `dev-toolbar` (impersonation) and `core/server-functions/execute` (raw function execution).

### Edge Cases & Error Scenarios

- A route that streams or returns a file is never an operation, even in a wave-1 module.
- A wave-1 route whose handler takes a whole-object replace (like `PUT /api/users/:id`) is described only if a partial call cannot clear data; otherwise it is `chat-excluded` with a note.
- A route removed from Express but still marked "not an operation" fails the guard.

### Permissions & Roles

Unchanged from Phase 1: visibility is route access of the signed-in user; execution goes through the real Express pipeline as that user.

---

## UI/UX Notes

No UI change. The Settings → API catalog list shows the new operations with their risk and override controls.

---

## Dependencies & Integrations

- Phase 1 registry, executor, tools and coverage guard.
- Culture overlays for en/fa/ar titles and examples.

---

## Open Questions

- [x] Q1: Wave split as above (wave 1 here; wave 2 the remaining core modules; wave 3 vertical-product and vertical-product-alt). **Resolved:** yes (approved 2026-12-10).
- [x] Q2: Work items: should "complete" be one operation that takes the transition name, or one operation per common transition (approve, reject)? **Resolved:** one operation with the transition name, plus `transitions` to list them — the workflow defines the transitions, not the platform.
- [x] Q3: Wave 2 holds about 405 routes, more than half of them Studio builder tools (component designer, portal and shell layout, API Talk, function code, table DDL, raw SQL). **Resolved (2026-12-11):** wave 2 describes the modules admins use day to day (see `wave-2-tasks.md`); the builder tools stay undescribed in the baseline until a later decision.

---

## Approval

| Role | Name | Date | Status |
| --- | --- | --- | --- |
| Product Owner | Operator | 2026-12-10 | `Approved` |

**Agent instruction:** Do not write code until Status is `Approved`.
