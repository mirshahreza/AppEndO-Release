# UI responsive pass — studio rollout tracker

> Tracker for `appendo-ui` responsive mode ([`modes/responsive.md`](modes/responsive.md)). Replaced by the #116 coverage ledger in step 6a.

**Rule:** one route per critic loop (390 + 1280 CDP + screenshots) until **STOP**. Update status here and append [`LESSONS.md`](./LESSONS.md) each session.

**Status:** `STOP` · `NEXT` · `pending` · `skip` (reason)

**Capture:** `http://127.0.0.1:3200/us/studio/<slug>` (dev default in this repo).

**Helper:** `useListPageToolbarScroll` in `src/shared/lib/useListPageToolbarScroll.ts` — collapse + optional merge with `presentation.handleScrollEnd`.

**Visual QA round 2 (operator 2026-03-24):** Full responsive pass (then `appendo-qa-ui-responsive-pass`, now `appendo-ui` responsive mode) again — **390 + 1280 navigate-after-emulation**, critic per route until **R2 STOP**. Code pass from r12–r21 does **not** skip capture. Screenshot round label: **r22+** (`{pageKey}-r22-390-default.png`, `{pageKey}-r22-1280-default.png`).

| R2 | Meaning |
|----|---------|
| `pending` | Not captured / no critic STOP yet |
| `STOP` | Critic STOP for R2 (P0/P1 clear) |
| `skip` | Out of scope (same as code rollout) |

**R2 queue:** process **#1 → #39** in order; update the tracker as each page gets critic **STOP**.

### R2 critic tracker

| # | pageKey | R2 |
|---|---------|-----|
| 1 | `users` | **CONTINUE** (r22: need 768 + nav-open + create dialog; P1 roles on phone card — see LESSONS) |
| 2 | `server-functions` | **CONTINUE** (r22: P1 desktop card cols/truncation, Create label at 1280, 768 search width — [critic](fa41f522-f84c-4e8f-a8ac-7bfb19415656)) |
| 3 | `package-manager` | **CONTINUE** (r22: P1 lifecycle touch/wrap + 1280 toolbar labels — [critic](a5db0d7d-3015-44a5-b9cc-ab3005784918)) |
| 4 | `roles` | **CONTINUE** (r22: 1280 table OK after recapture; P1 `name` minWidth patched; ADMIN card footer — `orderCardFooterGridRowActions` — [critic](e290e2c2-03fe-43e0-9166-6d8dede1aa9d), [critic](0b6c7b81-711b-4b03-a678-193377494259)) |
| 5 | `base-info` | **CONTINUE** ([critic](d4c3f602-b6a7-4fcb-a71c-810f6f4fa6a9): P0 touch targets 20px; recapture true 390) |
| 6 | `logs` | **CONTINUE** (r22 critic: filter + card View details + card fields — patched r23; recapture for STOP) |
| 7–13 | `record-events` … `scheduled-tasks` | pending |
| 14 | `data-sources` | **STOP** (r20) |
| 15–20 | `my-apis` … `platform-navigations` | pending |
| 21–26 | wave 2 | pending |
| 27–31 | wave 3 | pending |
| 32 | `data-studio` | pending |
| 33 | `sql-console` | **STOP** (r21 recapture) |
| 34 | `api-talk` | pending (r22 code: sidebar parity sql-console) |
| 35, 38–39 | dashboard, dev-reference, platform-transfer | skip |
| 36–37 | theme-designer, base-components | pending |
| 40–43 | wave 5 packages | skip |

---

## Wave 1 — List / CRUD grids (toolbar + AppTableGrid / catalog)

| # | pageKey | Route | Status | Notes |
|---|---------|-------|--------|-------|
| 1 | `users` | `/us/studio/users` | **STOP** | r12–r13 |
| 2 | `server-functions` | `/us/studio/server-functions` | **STOP** | Catalog anchor; `ToolbarActionGroupWithRefresh` |
| 3 | `package-manager` | `/us/studio/package-manager` | **STOP** | r13; Details `cardLabeled` |
| 4 | `roles` | `/us/studio/roles` | **STOP** | r14 — toolbar refresh group, collapse, `AppGridRowActions`, `cardLabeled` Edit |
| 5 | `base-info` | `/us/studio/base-info` | **STOP** | r15 — tree scroll owner, toolbar group + collapse |
| 6 | `logs` | `/us/studio/logs` | **STOP** | r15 — toolbar group + collapse (capture pending data) |
| 7 | `record-events` | `/us/studio/record-events` | **STOP** | r15 — same as logs |
| 8 | `in-app-notifications` | `/us/studio/in-app-notifications` | **STOP** | r16 — group + collapse, `cardLabeled` View |
| 9 | `chat-history` | `/us/studio/chat-history` | **STOP** | r16 — group + collapse |
| 10 | `libraries` | `/us/studio/libraries` | **STOP** | r16 — Install in group, collapse |
| 11 | `jobs` | `/us/studio/jobs` | **STOP** | r16 — enqueue in group + infinite scroll merge |
| 12 | `cache` | `/us/studio/cache` | **STOP** | r16 — flush in group + collapse |
| 13 | `scheduled-tasks` | `/us/studio/scheduled-tasks` | **STOP** | r16 — create in group + collapse |
| 14 | `data-sources` | `/us/studio/data-sources` | **STOP** | r19 — card grid scroll collapse; refresh in group; enrichment questions grid |
| 15 | `my-apis` | `/us/studio/my-apis` | **STOP** | r16 — refresh-only group + collapse |
| 16 | `my-feedback` | `/us/studio/my-feedback` | **STOP** | r16 — split master-detail; grid scroll collapse |
| 17 | `my-messages` | `/us/studio/my-messages` | **STOP** | r16 — retention in group, `cardLabeled` View |
| 18 | `feedback-inbox` | `/us/studio/feedback-inbox` | **STOP** | r19 — bucket header collapse + refresh group; list scroll |
| 19 | `platform-portals` | `/us/studio/platform-portals` | **STOP** | r16 — add portal in group + collapse |
| 20 | `platform-navigations` | `/us/studio/platform-navigations` | **STOP** | r16 — add nav in group + scroll merge |

---

## Wave 2 — Master–detail / split workspace

| # | pageKey | Route | Status | Notes |
|---|---------|-------|--------|-------|
| 21 | `file-manager` | `/us/studio/file-manager` | **STOP** | r17 — browser toolbar group + grid collapse |
| 22 | `git` | `/us/studio/git` | **STOP** | r17 — commit/connect in group; changes list scroll |
| 23 | `workbooks` | `/us/studio/workbooks` | **STOP** | r17 — catalog list panel |
| 24 | `my-workbooks` | `/us/studio/my-workbooks` | **STOP** | r17 — same `WorkbooksListPanel` |
| 25 | `workflows` | `/us/studio/workflows` | **STOP** | r17 — create in group; DL/SLA toggles stay inline |
| 26 | `work-items` | `/us/studio/work-items` | **STOP** | r17 — inbox header refresh group + list scroll |

---

## Wave 3 — Nested editors / inspectors

| # | pageKey | Route | Status | Notes |
|---|---------|-------|--------|-------|
| 27 | `idea-foundry` | `/us/studio/idea-foundry` | **STOP** | r17 — board scroll + New idea in group |
| 28 | `component-designer` | `/us/studio/component-designer` | **STOP** | r18 — palette catalog group + scroll |
| 29 | `settings` | `/us/studio/settings` | **STOP** | r18 — attributes, AI models, MCP, cultures, web fonts sections |
| 30 | `organization-chart` | `/us/studio/organization-chart` | **STOP** | r18 — shared `useScopedBaseInfoTree` + datasheet toolbar |
| 31 | `geographic-divisions` | `/us/studio/geographic-divisions` | **STOP** | r18 — same org-geo workspace |

---

## Wave 4 — Heavy workspaces / canvas

| # | pageKey | Route | Status | Notes |
|---|---------|-------|--------|-------|
| 32 | `data-studio` | `/us/studio/data-studio` | **STOP** | r18 — explorer toolbar; Sync in group |
| 33 | `sql-console` | `/us/studio/sql-console` | **STOP** | r19 code; r20 critic CONTINUE → r21 fix (no list collapse on doc toolbar; compact scripts panel) |
| 34 | `api-talk` | `/us/studio/api-talk` | **STOP** | r22 — compact sidebar + no doc-toolbar scroll collapse (parity sql-console) |
| 35 | `dashboard` | `/us/studio` (home) | **skip** | No `h-14` list toolbar; masonry `overflow-auto` only |
| 36 | `theme-designer` | `/us/studio/appearance` | **STOP** | r19 — token editor sub-toolbar + scroll |
| 37 | `base-components` | `/us/studio/base-components` | **STOP** | r19 — living toolbar sample uses refresh group |
| 38 | `dev-reference` | `/us/studio/dev-reference` | **skip** | Topic nav + column scroll; no list page toolbar |
| 39 | `platform-transfer` | `/us/studio/platform-transfer` | **skip** | Redirect → settings section; form scroll only |

---

## Wave 5 — Package / domain extensions (when installed)

| # | pageKey | Route | Status | Notes |
|---|---------|-------|--------|-------|
| 40 | installed package | package routes | **skip** | Package UI — run when installed |
| 41 | `crm` | `/us/studio/crm/*` | **skip** | Per package nav |
| 42 | `vertical-member-dossier` | `/us/studio/vertical-member-dossier` | **skip** | Domain package |
| 43 | Connection tools | package routes | **skip** | Package-dependent |

---

## Auth / install (out of studio shell)

| Route | Status | Notes |
|-------|--------|-------|
| `/login`, `/register`, … | skip | `dev-auth` only unless operator asks |

---

## Platform primitives (done — extend when a page exposes a gap)

- List card chrome: `LIST_PAGE_CARD_*`, virtual `gap` + `LIST_PAGE_CARD_GRID_INSET_CLASS`
- Toolbar: `page-toolbar-filters-cluster` hidden scrollbar; `ToolbarActionGroupWithRefresh`
- `useCollapsingListToolbar` / `useListPageToolbarScroll` + `listPageToolbarCollapsedClass`
- `AppGridRowActions` + `cardLabeled` on compact card primary
