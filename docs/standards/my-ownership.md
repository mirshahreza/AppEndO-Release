# "My": personal ownership of entities

> **Shard:** `my-ownership` · Decided by the owner on 2026-12-21

## Intent

Every new entity or package may need a personal side: *my* workflows, *my* reminders, *my* files. Adding an owner later means a migration, new access rules and a review of every query. So the question is asked **once, before building**, and the answer is written down. "No" is a valid answer; a silent skip is not.

## The reminder (agents MUST)

Before you build or plan any of these, remind the operator and ask **one** question:

- a new entity: a table, an Edge model, or a kind of file or JSON record that users create
- a new package, once for the package, with a suggested answer per entity
- a new automation, schedule, job kind or workflow feature that a user can start
- a first list page, or a first set of chat operations, for an entity that has no recorded decision

Ask in the operator's language, with answer buttons and your suggestion first. In Persian:

> «برای «<نام موجودیت>» مفهوم «مال من» را در نظر بگیریم یا رد شویم؟ پیشنهاد من: <سطح>، چون <یک دلیل کوتاه>.»

- **Ask once.** Several entities in one task go in one question. A recorded decision is not asked again unless the change would break it.
- **Do not ask** for bug fixes, styling, refactors, lookup vocabularies, logs, or a change that leaves ownership as it is.
- **Unattended run** (the operator said not to ask, or a skill runs in one pass): do not stop. Write your suggested level in the plan or PR, marked `assumed`, and list it in the closing message. An assumed level never opens private data to more people: when unsure, choose the narrower one.
- **Record the answer**, including `none`, in the spec, the package plan or the issue: entity, level, reason, date.

## Levels

| Level | Meaning | Example today |
|---|---|---|
| `none` | Shared or admin data; no personal side | Roles, Base Info, settings, logs |
| `my-view` | Shared records, plus a "mine" list: assigned to me, created by me, shared with me | Work items, My feedback |
| `owned` | Private: only the owner sees and changes it | Assistant memory, chats, saved filters |
| `owned-shareable` | Private, and the owner can share it with chosen people | MyOffice spreadsheets (package #206) |

**Shared definition, my instance.** When many users run the same thing, do not copy the definition per user. Keep one shared template and give each user an `owned` instance with their own input. Example: the assistant's approval workflow.

## How to choose

1. Does a person create it for their own use? → `owned`
2. Would they want to show it to someone? → `owned-shareable`
3. Is it the organization's record, but each person needs their part of it? → `my-view`
4. Is it configuration, vocabulary or a log? → `none`

## If the level is `owned` or `owned-shareable` (MUST)

- **Owner column:** `owner_user_id`, set by the server from the session. `created_by` is audit, not ownership; do not use it as the owner.
- **The owner is never client input:** no owner id in the body, query or tool arguments.
- **Every path is scoped:** list, get, update, delete, export, search, counts, file download, realtime events and caches. A record of someone else answers **404**.
- **Do not rely on Record Policy alone.** `recordScopeTree` does not apply on create, and ADMIN and DEVELOPER bypass it. Private data also needs the owner check in the repository or service.
- **Admins:** by default they see counts, status and errors, not the content. Access to content is an explicit, recorded decision.
- **Runs in the background:** scheduled jobs, workflows and assistant runs act **as the owner**, with a grant the owner can revoke, never as `SYSTEM` over personal data. The owner can see, pause and stop them.
- **Limits per user:** count, size, frequency and cost.
- **Lifecycle:** export and delete by the owner; say what happens when the user is removed (delete, transfer or keep) and when the package is removed.
- **Assistant:** operations act on the caller's own records. An `owned` entity may be offered to the public assistant only when its package declares it suitable; installing a package never opens it by itself.

For `my-view`: the server computes "mine" from the session, and the full list keeps its own access rule.

## UI

- One entry per concept, named "My …" through translation keys (`ui.i18n.translation-keys-only`). Reuse the shared list page with the scope fixed; do not build a second page family.
- An admin list and a "My" list are two routes with two access rules, not one page with a client-side filter.
- Do not add a "My" page for level `none`.

## NEVER

- Open an admin route (`/api/workflows`, `/api/scheduler`, `/api/jobs`) to ordinary users to get a "My" feature. Add a separate owner-scoped route.
- Filter "mine" only in the browser or only in the assistant's prompt.
- Convert an existing shared entity to `owned` without a plan for its existing rows.

## Files

- Reference for `owned-shareable`: installable package modules (e.g. personal office / spreadsheet packages) that own their tables and reuse `FunctionAccessControl` on each row — see GitHub issue #206 for MyOffice.
- Reference for `owned`: `src/server/services/ai/userMemory.service.ts`, `src/server/domain/files/storedFileRepository.ts`
- Row scope: [`record-policy.md`](./record-policy.md) · API descriptions: [`ai-mcp.md`](./ai-mcp.md)

**IDs:** `platform.my-ownership.decide-before-build`, `platform.my-ownership.owned-contract`.
