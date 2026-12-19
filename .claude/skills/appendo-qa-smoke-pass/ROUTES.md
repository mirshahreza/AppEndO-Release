# App smoke pass — studio route queue

**Rule:** process **top to bottom**. Status: `pending` · `NEXT` · `PASS` · `FAIL` (fixed) · `skip` (reason).

**Base URL:** `http://127.0.0.1:3200/us/studio`

**Tiers:** default `T0–T3` per skill. `t0-t1-only` = no modal/nested probe without operator approval.

Refresh this table from `src/config/platform-registry/navigation/studio.json` + CODEBASE_INDEX §Registry-only when nav changes.

| # | pageKey | Route | Tiers | Status | Notes |
|---|---------|-------|-------|--------|-------|
| 1 | `dashboard` | `/us/studio` | t0-t1 | PASS | Home masonry |
| 2 | `users` | `/us/studio/users` | T0–T3 | PASS | T2 Add Individual; T3 skip (no nested editor URL) |
| 3 | `server-functions` | `/us/studio/server-functions` | T0–T3 | PASS | T2 create modal; T3 edit/new OK |
| 4 | `package-manager` | `/us/studio/package-manager` | T0–T2 | PASS | T2 Package Builder wizard |
| 5 | `roles` | `/us/studio/roles` | T0–T2 | PASS | Fixed missing `ListPageShell` import |
| 6 | `base-info` | `/us/studio/base-info` | T0–T2 | PASS | Wired `useCollapsingListToolbar` for tree scroll |
| 7 | `logs` | `/us/studio/logs` | T0–T2 | PASS | Removed stale `onListBodyScroll` reference |
| 8 | `record-events` | `/us/studio/record-events` | T0–T2 | PASS | |
| 9 | `in-app-notifications` | `/us/studio/in-app-notifications` | T0–T2 | PASS | |
| 10 | `chat-history` | `/us/studio/chat-history` | T0–T2 | PASS | |
| 11 | `libraries` | `/us/studio/libraries` | T0–T2 | PASS | T2 Install |
| 12 | `jobs` | `/us/studio/jobs` | T0–T2 | PASS | T2 Enqueue |
| 13 | `cache` | `/us/studio/cache` | T0–T2 | PASS | |
| 14 | `scheduled-tasks` | `/us/studio/scheduled-tasks` | T0–T2 | PASS | T2 Create |
| 15 | `data-sources` | `/us/studio/data-sources` | T0–T2 | PASS | |
| 16 | `my-apis` | `/us/studio/my-apis` | T0–T2 | PASS | Fixed `ListPageShell` + scroll handler |
| 17 | `my-feedback` | `/us/studio/my-feedback` | T0–T2 | PASS | |
| 18 | `my-messages` | `/us/studio/my-messages` | T0–T2 | PASS | Fixed `page.onGridScroll` → `handleGridScroll` |
| 19 | `feedback-inbox` | `/us/studio/feedback-inbox` | T0–T2 | PASS | |
| 20 | `platform-portals` | `/us/studio/platform-portals` | T0–T2 | PASS | |
| 21 | `platform-navigations` | `/us/studio/platform-navigations` | T0–T2 | PASS | |
| 22 | `file-manager` | `/us/studio/file-manager` | T0–T2 | PASS | |
| 23 | `git` | `/us/studio/git` | T0–T2 | PASS | |
| 24 | `workbooks` | `/us/studio/workbooks` | T0–T3 | PASS | T3 edit/new OK |
| 25 | `my-workbooks` | `/us/studio/my-workbooks` | T0–T2 | PASS | |
| 26 | `workflows` | `/us/studio/workflows` | T0–T3 | PASS | T3 edit/new OK |
| 27 | `work-items` | `/us/studio/work-items` | T0–T2 | PASS | |
| 28 | `idea-foundry` | `/us/studio/idea-foundry` | T0–T3 | PASS | T3 edit/new OK |
| 29 | `component-designer` | `/us/studio/component-designer` | T0–T2 | PASS | |
| 30 | `client-components` | `/us/studio/client-components` | T0–T3 | PASS | T3 edit/new OK |
| 31 | `settings` | `/us/studio/settings` | T0–T2 | PASS | |
| 32 | `organization-chart` | `/us/studio/organization-chart` | T0–T2 | PASS | Fixed org-geo `ListPageShell` JSX + import |
| 33 | `geographic-divisions` | `/us/studio/geographic-divisions` | T0–T2 | PASS | Same org-geo workspace fix |
| 34 | `data-studio` | `/us/studio/data-studio` | T0–T3 | PASS | T3 skip (no fixture object) |
| 35 | `sql-console` | `/us/studio/sql-console` | T0–T1 | PASS | |
| 36 | `api-talk` | `/us/studio/api-talk` | T0–T1 | PASS | |
| 37 | `theme-designer` | `/us/studio/appearance` | T0–T2 | PASS | |
| 38 | `base-components` | `/us/studio/base-components` | T0–T2 | PASS | |
| 39 | `dev-reference` | `/us/studio/dev-reference` | t0-t1 | PASS | |
| 40 | `platform-transfer` | `/us/studio/platform-transfer` | t0-t1 | PASS | Redirect to settings |

## Package / optional (skip unless installed)

| pageKey | Route | Status | Notes |
|---------|-------|--------|-------|
| `vertical-*` | `/us/studio/vertical/…` | skip | Package not in nav — use `appendo-qa-vertical-product-i18n-visual-pass` when installed |

## Auth routes (only when operator asks)

| Route | Status |
|-------|--------|
| `/us/login` | skip |
