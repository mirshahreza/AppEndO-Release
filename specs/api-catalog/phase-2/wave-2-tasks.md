# API Catalog for EndO — Phase 2 Wave 2 Implementation Tasks

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 2, wave 2) |
| **Spec reference** | `specs/api-catalog/phase-2/spec.md` (Q3) |
| **Plan reference** | `specs/api-catalog/phase-2/plan.md` (same design as wave 1) |
| **Status** | `In Progress` |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |

Same contract as wave 1: read each handler before describing it, one `*.routes.descriptions.ts` per module, risk floor (a change is never `read`), en/fa/ar title and examples, plumbing and chat-excluded routes marked in `nonOperationRoutes.ts`.

## Scope (Q3)

**Described in this wave** — the modules admins use day to day:

| Module | Routes | Operations |
|--------|--------|-----------|
| Feedback | `/api/feedback` | admin inbox, read, claim, assign, set status, reply; my feedback, send, reply; page comments (read, reply, vote) |
| Workbooks | `/api/workbooks` | list, shared with me, read, create, rename, share, delete |
| Profile | `/api/profile` | read my profile, my attributes, edit my editable fields |
| Record policy | `/api/record-policy` | list and read policies, explain access, dimensions, bindings (read); change and delete are `sensitive` |
| Settings (read) | `/api/settings` | read security, performance, session context, attributes; writes stay undescribed |
| Dashboard | `/api/dashboard/summary` | summary |
| Workflow definitions | `/api/workflows` | revisions, dossier, impact checks, validate, publish, unpublish, disable, re-enable, archive |
| Data API | `/api/data-api/definitions` | list, read, try, publish, unpublish |
| Data sources | `/api/data-sources` | list, test one, test all |
| HTTP connections | `/api/http-connections` | list, read, call |
| Message dispatches | `/api/user-message-dispatches` | list, read |
| Retention | `/api/retention` | destinations, dry run |
| DB enrichment | `/api/db-enrichment` | runs, metrics, questions, dismiss |
| About | `/api/about` | version info |

**Left undescribed** (in the baseline, for a later decision): component designer, platform layout (portals, shells, mounts, navigation, page modules, route bindings, fonts, cultures), API Talk, function code, data source objects (DDL, truncate, raw query), Data API models and datasheets, workflow design and import, package import and export, settings writes and transfer, cache, PWA, MCP config, appearance presets.

> **Decided (2026-12-19, #31 Phase 2):** every route left here is now either described (`studio-builders`, `data-builders`, `dev-tools`, `settings-admin`, `layout-workflow-builders` `.routes.descriptions.ts`) or marked in `nonOperationRoutes.ts` with a reason; the undescribed baseline is empty.

---

## Tasks

- [x] Feedback
- [x] Workbooks
- [x] Profile
- [x] Record policy
- [x] Settings (read), dashboard, about
- [x] Workflow definitions
- [x] Data API definitions, data sources, HTTP connections
- [x] Message dispatches, retention, DB enrichment
- [x] Plumbing marks for UI-only routes of these modules
- [x] en / fa / ar title and examples; `codegen:culture-bundles`
- [x] Tests: wave-2 modules covered; search-quality prompts; composite `run()` bodies
- [x] Undescribed baseline rewritten
- [x] `npm run ci:local` — all six checks pass
- [x] Browser check: Settings → API catalog lists the new operations (us and ir titles)
- [ ] PR (`[Claude]` title, `[skip ci]` commits, results table); owner sign-off

---

## Implementation Notes

**Result:** 78 new operations (191 in all). Undescribed routes 811 → 710. `apiCatalogWave2.test.ts` pins the ten routes of the wave-2 modules that are left out on purpose.

**Operations per module** (risk in brackets when not `read`):

- `core.feedback`: subjects, mine, mineGet, inbox, get, pageComments, pageComment; send, mineReply, reply, claim, assign, setStatus, pageReply, vote (write)
- `core.workbooks`: list, shared, get; create, rename, share, delete (write)
- `core.profile`: get, attributesSummary, linkedIdentities, editableFields, editableAttributes; setField, setAttribute (write)
- `core.recordPolicy`: policies, policy, binding, explain, dimensions, dimension; deletePolicy, deleteBinding (sensitive)
- `core.settings`: attributes, profileFields, sessionContext, performance, apiExposure; `core.dashboard.summary`; `core.about.get`
- `core.workflows`: dossier, revisions, publishDiff, unpublishImpact, deleteImpact; validate (write); publish, unpublish, disable, reEnable, archive, delete (sensitive)
- `core.dataApi`: list, get; publish, unpublish (sensitive)
- `core.dataSources`: list; test, testAll (write: POST routes)
- `core.httpConnections`: list, get; call (sensitive, open-world)
- `core.messageDispatches`: mine, get, all
- `core.retention`: destinations; dryRun (write: POST route)
- `core.dbEnrichment`: runs, metrics, documentation, questions; start, answer, dismiss (write)

**Left undescribed on purpose** (the coverage test lists them): `PUT /api/profile` and `PUT /api/profile/me` (whole-profile replace; the partial-update follow-up), `PUT /api/record-policy/policies` and `/bindings` (a whole rule document, written in its editor), HTTP connection create, edit, delete and spec parsing, the retention destination test, and the DB enrichment AI answer draft.

**Deviations and findings:**

1. `chat-excluded` added: `GET /api/settings` (the whole settings file, not redacted), `GET /api/settings/security` (shows the start of the token secrets), `GET /api/settings/export/platform`, `POST /api/data-api/definitions/:id/try` (runs the API as any test user, admins included: impersonation), `POST /api/retention/run`.
2. `normalizeRouteShape` now drops a parameter pattern before splitting: `:id([^/]+)` contains a `/` and used to split into two segments, so such routes could never match a description.
3. `setOneAttribute` and `attributeFields` (users descriptions) now take a path builder and are exported, so `core.profile.setAttribute` reuses them.
4. Workflow changes read the designer projection first for `stateVersion` / `draftVersion`; the dossier has no `stateVersion`.
5. `core.workbooks.share` resolves usernames to access keys (email, or id) and keeps the workbook's access mode.
6. `core.workflows.delete` added beside archive (scope listed archive only), marked destructive, pointing to `deleteImpact` and `archive` first.
