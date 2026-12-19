# appendo-qa-ui-responsive-pass — run learnings (append-only)

Agents **append** a dated block after every engagement that ended with critic **CONTINUE** or operator feedback. Then **promote** durable rules into [`SKILL.md`](./SKILL.md) §Capture protocol / §CRUD checklist / §Patch playbook so the next run starts smarter.

Format for each entry:

```markdown
## YYYY-MM-DD — <pageKey> (<route>)

### Capture mistakes
- …

### Product / layout surprises
- …

### Promoted to SKILL (yes/no + section)
- …
```

---

## 2026-09-25 — vertical-members-all + vertical-member-dossier (vertical-product persons)

### Product / layout surprises
- Vertical phase-3 scaffold forced `presentation: table` + `compactPhoneLayout` / `compactTabletLayout: table-scroll` on member directory and nakhebin — full horizontal table on phone (P0). Fix in `scripts/vertical-phase3/verticalDesignerScaffold.ts` → `auto` + `cards`; republish `republish-vertical-members.ts` / `republish-vertical-nakhebin.ts`.
- Member dossier: content header row needed `flex-col` + `overflow-x-hidden` on scroll host; hero stats `grid-cols-1` on phone.

### Promoted to SKILL
- no (vertical-specific scaffold; pattern already in §CRUD playbook)

---

## 2026-09-25 — users (`/us/studio/users`) — desktop toolbar overlap

### Product / layout surprises
- **Filter vs Create overlap at `lg+`:** shrink-0 filter hosts made flex `min-content` wider than the row; actions then painted on top (worse with `z-index` on actions). Fix: `index.css` **grid** `minmax(0,1fr) auto` on `.page-toolbar:not(.page-toolbar-multi-row)` + `lg:w-auto` on filters token; scroll inside filters cluster.

### Promoted to SKILL
- yes — §List toolbar anti-pattern table (`w-full` at `lg+`)

---

## 2026-03-24 — users (`/us/studio/users`)

### Capture mistakes
- Switching `Emulation.setDeviceMetricsOverride` **before** `browser_take_screenshot` completes labels files wrong (e.g. `r2-390-nav` contained a desktop frame). **Rule:** one viewport per capture batch; screenshot → only then change emulation.
- Tablet shots without `Runtime.evaluate` confirming `innerWidth === 768` produced false P0 (desktop table at “768”). **Rule:** log `{ innerWidth, innerHeight }` in critic prompt for D/E.
- Nav drawer shot taken **during** open animation or with wrong viewport → backdrop-only frames. **Rule:** click hamburger → wait ≥500ms → `browser_snapshot` must list drawer items (`Search menu`, current route) → then screenshot.
- MCP screenshot canvas is sometimes **scaled** in critic vision; tell critic to trust **filename + prompt innerWidth** over white letterboxing in the image.

### Product / layout surprises
- **Bounded bleed ≠ toolbar bleed:** `SHELL_BOUNDED_HORIZONTAL_PAD_CLASS max-lg:px-0` is the white **host** edge; `PAGE_TOOLBAR_CONTAINER` keeps `px-3 sm:px-5`. Do not zero toolbar padding without updating `ui-toolbar.md`.
- **`splitGridRowActions` with `maxVisible: 1`:** old formula `inlineCount = visible - 1` yielded **zero** inline actions on phone cards (only ⋯). Fix: `Math.max(1, visible - 1)` when overflow needed — affects **all** card footers.
- **Desktop toolbar:** `overflow-x-auto` + `min-w-0` on filters cluster + uncapped Roles multi-select (`w-[20rem]`) **shrinks search to 0** at `lg`. Fix: `shrink-0` on search host; cap Roles width on `lg`; no horizontal scroll in toolbar at desktop.
- **Card fields:** empty roles / lock audit render as bare `—` rows — use `card.phoneRole` / `tabletRole: 'hidden'` when desktop-only or redundant with footer actions.
- **Visibility defaults:** `ListFilterToolbarControl` `hide-phone`, `ToolbarActionGroupWithRefresh` for refresh-in-⋯ on compact; override per page in toolbar props, not page-level `hidden` classes.

### Promoted to SKILL
- yes — §Capture protocol, §CRUD list checklist, §After critic CONTINUE, §Patch playbook

---

## 2026-03-24 — users round 4 (post skill upgrade)

### Capture mistakes
- `setDeviceMetricsOverride` without `browser_navigate` can make desktop JPEGs look like 390 — reload + snapshot tier cue (`Collapse sidebar`) before 1280 shots.
- MCP vision may mislabel viewport; critic prompt must carry `innerWidth` and a11y cues.

### Product / layout surprises
- **StepWizardShell** missed `isCompactChromeTier` — user-create wizard floated as a card on phone; aligned with `CREATE_EDIT_MODAL_PHONE_*`.
- **Card footer ⋯** stayed 20×20 because `GridRowActionsOverflow` ignored `density="card"`.

### Promoted to SKILL
- yes — navigate-after-emulate, desktop snapshot cues, StepWizardShell playbook row

---

## 2026-03-24 — operator: hide Studio tools on compact chrome

### Product
- Studio tools duplicated below `lg` in header utility cluster — operator wants **none** on phone/tablet; desktop entry via `ShellHeaderPageActions` (`hidden lg:flex`) unchanged.

### Promoted to SKILL
- no (access-assistant shard + projectStandards only)

---

## 2026-03-24 — operator: study Material 3 + Fluent 2 for skills

### Research
- M3: compact/medium/expanded bands, modal drawer, fullscreen dialog on compact, reflow over pan.
- Fluent 2: reposition/reflow/show-hide/re-architect; 44/48 touch; 320 design floor; spacing/hierarchy.

### Promoted to SKILL
- yes — §Design-system lens in ui-responsive-pass; ui-visual-pass hierarchy note; ui-responsive.md crosswalk

---

## 2026-03-24 — users round 5

### Capture
- Desktop 1280 valid after `navigate` post-emulate (`hasCollapseSidebar: true`).
- Auto-review may block first `browser_click`; retry with smart-mode approval if hamburger needed.

### Critic CONTINUE
- **P0:** lock/roles hidden on cards when columns `phoneRole: hidden` — admin could not lock or assign roles on compact.
- **P1:** tablet Roles `w-full` caused 4-row toolbar — use `max-lg:flex-1 basis-[12rem]`; edit only via hover on name.
- **P1 desktop:** email column had empty header + truncation (partial: label + minWidth).

### Patched
- `createUserCardRowActions`: edit profile, edit roles, toggle lock; roles + lock card fields visible; toolbar Roles reflow; email label/minWidth; coarse pointer underline on profile title.

### Promoted to SKILL
- yes — §Auto skill upgrade (operator never reminds); CRUD playbook compact admin state row

---

## 2026-03-24 — platform wave (operator: whole app, not one page)

### Product
- **ToolbarFilterSelect** multi host was fixed `w-[20rem] shrink-0` — every page with roles/status multi-select inherited tablet **4-row toolbars**. Fix in `surfaceClasses` + component default lifts Users, Idea Foundry, designer grids, CRUD Set consumers.
- **Packages** still used ad-hoc `UiSelect` `w-full sm:w-44` for status — migrated to `ToolbarFilterSelect`; explicit `compact.tablet.cardsPerRow: 2` on grid (aligns with default contract).
- **ToolbarSearchInput** token gained `shrink-0` so desktop filter rows do not collapse search to zero beside wide selects.

### Promoted to SKILL
- yes — §Rollout strategy platform sub-loop first

---

## 2026-03-24 — users round 6

### Capture
- Screenshot `filename` must be **basename only** — full path double-prefixes and fails EINVAL.
- `390-nav-open` byte-identical to default when drawer already closed — open hamburger **before** shot B; verify snapshot shows `Close navigation menu` + `Search menu`.

### Critic CONTINUE (patched same session)
- **P0 (partial):** `PAGE_TOOLBAR_FILTERS_CLUSTER` `lg:flex-nowrap` sheared Filter at 1280 with sidebar — platform fix: wrap until `xl:flex-nowrap`.
- **P1:** `cardLabeled` on Login As demoted edit — moved to Edit profile; duplicate ACCOUNT headers; empty roles `—` on compact; lock status copy `Not locked`.

### Promoted to SKILL
- yes — capture basename gate; toolbar filter wrap until xl

---

## 2026-03-24 — users round 7 + package wave

### Critic
- **1280 overlap:** Filter vs Add Individual — viewport `xl` labels fire at 1280 while content width is ~990 with sidebar; fix **platform**: toolbar labels `2xl+`, `PAGE_TOOLBAR_SINGLE_ROW` wrap `lg`–`xl`.
- **Card footer:** `login-as` first in array beat `cardLabeled` sort until `AppGridRowActions` reorder + move login-as to end of list.
- **Desktop shot:** must wait for grid (not "Loading users…") before 1280 capture.

### Package Manager
- Lifecycle row: `flex-wrap lg:flex-nowrap` on operations cell so Repack does not clip on compact cards.

### Promoted to SKILL
- yes — desktop capture wait for data; cardLabeled ordering in shared `AppGridRowActions`

---

## 2026-03-24 — operator: toolbar overlap + scroll chrome

### Root cause
- `index.css` `.page-toolbar > .flex { max-height: 2rem }` applied to **filters cluster** too — wrapped filters painted over the grid.
- `lg:flex-wrap` on `PAGE_TOOLBAR_SINGLE_ROW` fought the fixed h-14 lock.

### Fix
- `page-toolbar-filters-cluster` / `page-toolbar-actions-cluster`; filters `nowrap` + horizontal scroll at lg+; roles select narrower until `2xl`; Users person type `wide-only`.
- `useCollapsingListToolbar` on Users (M3 / iOS scroll pattern).

### Promoted to SKILL
- yes — ui-responsive §List page scroll chrome; ui-toolbar filter tiers

---

## 2026-03-24 — operator: write toolbar/filter/scroll into skills

### Request
- Document toolbar overlap fix, fundamental filter bar model, and scroll-linked header behavior in **relevant skills** (not only shards).

### Promoted to SKILL
- yes — `appendo-qa-ui-responsive-pass/SKILL.md` §List toolbar, filter bar, and scroll chrome; critic P0 overlap; capture F; `appendo-build-crud-set/SKILL.md` responsive filter bar bullet

---

## 2026-03-24 — users round 8

### Critic
- **Toolbar P0 cleared** at 1280 — single h-14 row, no overlap with grid header.
- **P1:** card label `Edit Profile #{id}` — use `profile.actions.editProfile` on card actions; email `minWidth` 280.
- **Scroll F:** must scroll **grid body** (`AppTableGrid` onScroll host), not `window`.

### Promoted to SKILL
- yes — capture F scroll container note (already in §List toolbar)

---

## 2026-03-24 — toolbar scrollbar + catalog card reference

### Operator
- Desktop toolbar showed a **horizontal scrollbar** in the h-14 band (Server Functions screenshot).
- **Card model:** all pages should match **Server Functions** `DevelopmentCatalogCard*` chrome (images attached).

### Fix
- Hide scrollbars on `.page-toolbar-filters-cluster` at `lg+` (`scrollbar-width: none` / webkit); drop duplicate `lg:overflow-x-auto` on `PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS`; `overflow-x: clip` on `.page-toolbar`; Server Functions HTTP method → `ToolbarFilterSelect`.

### Promoted to SKILL
- yes — §Catalog / list card chrome; hidden toolbar scrollbar gate

---

## 2026-03-24 — users round 9

### Critic CONTINUE
- **P0:** `listPageToolbarCollapsedClass` opacity-only — `index.css` `h-14 !important` kept blank band; fix `page-toolbar-scroll-collapsed` height 0 override.
- **P1:** SF method select clipped after hidden scrollbar — shorter labels + `lg:max-w-[8.5rem]` host; Users row actions / ACCOUNT width / 390 ⋯ touch — backlog.
- **P2:** Users phone cards ≠ DevelopmentCatalogCard layout (operator wants SF reference long-term).

### Promoted to SKILL
- yes — scroll collapse must opt out of h-14 lock

---

## 2026-03-24 — users round 10

### Patch
- `page-toolbar-scroll-collapsed` verified (`height: 0` computed after grid `scroll` event).
- Users actions column → `AppGridRowActions` + ⋯ overflow; narrower actions width frees table budget.
- Audit cells skip empty actor line; lock column width 96; email `minWidth` 300; roles select `max-lg:w-full`.

### Capture
- Dispatch `scroll` on `[data-table-grid-scroll-owner]` — setting `scrollTop` alone does not collapse toolbar.

### Critic r10
- Collapse P0 **pass** (56px reclaimed).
- New P0: table ~52px wider than host — ⋯ clipped; cap audit persisted widths + roles 88px + AppGridRowActions.

### Promoted to SKILL
- yes — grid scroll capture must `dispatchEvent('scroll')` after programmatic scrollTop

---

## 2026-03-24 — operator: list card unity (Users mobile “flat”)

### Decision
- Same **raised tile** (`APP_TABLE_GRID_CARD_CLASS`) on phone/tablet for catalog + CRUD; shared `LIST_PAGE_CARD_GRID_GUTTER_CLASS`.
- Inner layout: catalog (`DevelopmentCatalogCard*`) vs record (`AppTableGrid`); table at `lg+` for `auto` is not flattening.

### Promoted to SKILL + shards
- yes — ui-grid §List card chrome; ui-responsive; projectStandards `ui.grid.list-card-chrome`

---

## 2026-03-24 — list card spacing/shadow parity (r11)

### Operator
- Users mobile cards must match SF on **gap, shadow, padding** — not only outer border.

### Platform
- `LIST_PAGE_CARD_SHELL_CLASS` (px-2 py-1.5, shadow-sm, shared hover); `LIST_PAGE_CARD_GRID_GAP_CLASS`; footer `mt-1 pt-1`.
- AppTableGrid card body: tighter primary gap; no divide-y stack; subtitle `text-xs`.
- Users: `phoneRole`/`tabletRole` hidden on roles + lock labeled rows on compact cards.

### Promoted to SKILL
- yes — update §Catalog card chrome tokens in SKILL

---

## 2026-03-24 — virtual card list gap (r12)

### Root cause
- `AppTableGridVirtualCardList` uses absolute `translateY` rows inside `flex flex-col gap-2` — **CSS gap is ignored**; Users (25+ rows) looked edge-to-edge vs Server Functions catalog grid.

### Fix
- `LIST_PAGE_CARD_GRID_GAP_PX` + `useVirtualizer({ gap })` in `AppTableGridCardBody.tsx`.

### Promoted to SKILL
- yes — §Catalog / list card chrome virtual gap gate

---

## 2026-03-24 — Users desktop overflow + card gap verify (r12)

### Root cause (1280)
- Account column `minWidth: 300` + fixed audit/login/actions widths → table `scrollWidth` 1094 vs host `clientWidth` 968 (~126px clip on ⋯).

### Fix
- `USER_GRID_ACCOUNT_MIN_WIDTH` 160 + `USER_GRID_PERSISTED_WIDTH_CAPS` in `normalizeUsersGridColumnLayout`.

### Verify
- CDP: overflow 0 at 1280; mobile virtual cards `gap` 8px between articles.
- Dev URL port **3200** (not 3000) in this workspace.

### Promoted to SKILL
- no (page-specific width caps; grid unity already in ui-grid)

### Critic r12 → patch
- Virtual list: inset wrapper (`LIST_PAGE_CARD_GRID_INSET_CLASS`) — cards were full-bleed at x=0.
- Server Functions: `ToolbarActionGroupWithRefresh` (Refresh into ⋯ on compact).

### Promoted to SKILL
- yes — virtual inset + gutter gate updated

---

## 2026-03-24 — Package Manager wave (r13 start)

### Platform lift
- `useCollapsingListToolbar` + `listPageToolbarCollapsedClass` on `PackagesToolbar` (parity with Users scroll-linked toolbar).

### r13 verify (CDP + critic)
- Users **STOP** (390 card inset/gap, 1280 overflow 0, toolbar collapse height 0).
- Packages: scroll-linked toolbar; `cardLabeled: true` on Details footer (parity with Users).
- Packages **STOP** after labeled Details recapture (`packages-r13-390-after.png`).
- SF: `ToolbarActionGroupWithRefresh` (earlier r12).

### P2 backlog
- Package card lifecycle cluster density / hierarchy on phone (product, not chrome).

---

## 2026-03-24 — Full studio queue + Roles (r14)

### Operator
- Pass all pages in order without picking routes — use `ROLLOUT.md`.

### Roles STOP
- `ToolbarActionGroupWithRefresh`, `useCollapsingListToolbar`, `getCardRowActions`, `AppGridRowActions` (6 tools → ⋯), `cardLabeled` Edit on phone.
- CDP: 390 cardLeft 12, footer "Edit role"; 1280 grid/page overflow 0.

### Promoted to SKILL
- yes — `ROLLOUT.md` mandatory queue

---

## 2026-03-24 — ROLLOUT queue + Base Info / Logs / Record events (r15)

### Platform
- `BaseTreeGrid` optional `onScroll` + `data-table-grid-scroll-owner` on scroll hosts (tree list pages).

### Pages STOP
- Base Info: hybrid-stacked already; toolbar group + collapse.
- Logs + Record events: mirror Users toolbar/collapse; infinite scroll preserved in `handleGridScroll`.

### Next in ROLLOUT
- `in-app-notifications` (#8)

---

## 2026-03-24 — Wave 1 batch (r16)

### Platform
- `useListPageToolbarScroll` — wraps `useCollapsingListToolbar` + optional chained `onScroll` (infinite load).

### Wave 1 STOP (code pass)
- #8–13, #15–17, #19–20: `ToolbarActionGroupWithRefresh`, collapse, `compact.tablet.cardsPerRow: 2` where `AppTableGrid`.
- In-app + my-messages: `cardLabeled` on single View action.
- Still **pending**: `data-sources` (card grid), `feedback-inbox` (custom list chrome).

### Next in ROLLOUT
- Wave 2 `#21` `file-manager`

---

## 2026-03-24 — Wave 2 master–detail (r17)

### STOP (code)
- File manager browser: `ToolbarActionGroupWithRefresh` (upload/mkdir/delete), grid scroll collapse.
- Git: right cluster commit + connect remote in group; refresh in ⋯; changes panel `onScroll`.
- Workbooks / my-workbooks: shared `WorkbooksListPanel` — create in group + catalog scroll merge.
- Workflows: create in group; Dead letters / SLA stay as toggle buttons (watch phone overflow).
- Work items: inbox refresh group + list scroll collapse.

### Next
- Wave 3 `#27` `idea-foundry`

---

## 2026-03-24 — Wave 3 nested editors (r18)

### STOP (code)
- Component designer palette sidebar: refresh group; Create split button unchanged; catalog scroll collapse.
- Settings list sections: attributes, AI models tree, MCP grid, cultures cards, web fonts — toolbar group + scroll.
- Org chart + geographic divisions: `useScopedBaseInfoTree` exposes `handleTreeScroll`; datasheet toolbar uses group for Create.

### Next
- Wave 4 `#32` `data-studio`

---

## 2026-03-24 — Wave 1 gaps + Wave 4 close (r19)

### STOP (code)
- `data-sources`: card catalog `onScroll`, toolbar refresh group + collapse; enrichment questions panel matches list pattern.
- `feedback-inbox`: work-items-style header collapse + refresh in ⋯ on compact.
- `sql-console`: results `DataSourceQueryResultView` scroll → document toolbar collapse.
- `api-talk`: response headers/tests scroll owners; request toolbar collapse.
- `theme-designer`: `ThemeTokenEditor` sub-toolbar collapse on token list scroll.
- `base-components`: toolbar living sample `ToolbarActionGroupWithRefresh`.

### skip (documented in ROLLOUT)
- Dashboard (no list toolbar), dev-reference (sandbox layout), platform-transfer (settings redirect), Wave 5 packages.

### Critic
- Not run for r19 batch — code STOP per operator “continue without per-page prompts”.

---

## 2026-03-24 — Visual QA data-sources + sql-console (r20–r21)

### Critic r20
- **data-sources:** STOP (390 + 1280) — toolbar tiers, refresh in ⋯ on phone, card chrome OK; P2 copy only.
- **sql-console:** CONTINUE — P0 `min-w-[720px]`, three-pane at 390, clipped Save/Export at 1280; P1 list-toolbar collapse hid Run/Save on results scroll (wrong pattern for document toolbar).

### Patches r21 (sql-console only)
- Removed `useListPageToolbarScroll` from `SqlConsoleDocument` (document actions ≠ list page toolbar).
- `min-w-0` + `PAGE_TOOLBAR_FILTERS_CLUSTER` / `ACTIONS_CLUSTER`; export bar `start-3 end-3 max-w-full flex-wrap`.
- `SqlConsolePage`: scripts sidebar `collapsible`, `defaultCollapsed` on compact chrome, hide panel when collapsed; split handle **Expand left panel**.

### Recapture r21
- 1280: Save + Export labels intact; sidebar expandable via handle.
- 390: full-width editor + Run visible; scripts panel collapsed (operator expands via left handle).

---

## 2026-03-24 — Visual QA round 2 (operator: full studio pass again)

### Scope
- Re-run `@appendo-qa-ui-responsive-pass` critic loop (390 + 1280, navigate after emulation) for **all** studio routes #1–39; see `ROLLOUT.md` **R2 critic tracker**.
- Screenshot prefix **r22+**; do not reuse r20 filenames.

### Platform (before / during queue)
- **api-talk:** mirror sql-console r21 — `collapsible` scripts sidebar, `defaultCollapsed` on compact; removed list-toolbar collapse from `ApiTalkRequestEditor` (Send/Save must stay visible).

### Next
- **#1 users** — R2 capture + critic, then #2 server-functions, …

### R2 users critic (r22, [R2 critic users retry](41c01ffc-3fb6-49f9-8b92-87ace7434eae))
- **CONTINUE** — 390/1280 captures OK (no P0); missing **768**, nav-open 390, create dialog.
- **P1 (page):** Roles filter on phone but `roles` hidden on card — consider compact roles chip on compact card.
- **P1 (platform):** Toolbar action labels at 1280 vs `2xl` in `TOOLBAR_ACTION_LABEL_CLASS` — resolve shard/token before page patch.
- Prior subagent run cancelled; retry succeeded.

### R2 server-functions (r22, [critic](fa41f522-f84c-4e8f-a8ac-7bfb19415656))
- **CONTINUE** — 390/768/1280 captured; no P0.
- P1: 1280 catalog 5-col name truncation; inconsistent date on cards; Create icon-only at xl; 768 search vs filter width balance.

### R2 package-manager (r22, [critic](a5db0d7d-3015-44a5-b9cc-ab3005784918))
- **CONTINUE** — Details `cardLabeled` OK; no P0.
- P1: lifecycle buttons ~24px + 2+1 wrap on phone; Uninstall first tap target; 1280 toolbar icon-only (Package Builder labeled at 768).

### R2 roles + base-info (r22)
- **roles** [critic](e290e2c2-03fe-43e0-9166-6d8dede1aa9d): phone ADMIN card showed disabled `Edit role` as the only visible footer action — promote `cardLabeled` to first enabled action in `orderCardFooterGridRowActions` (shared card footer).
- **roles** [critic](0b6c7b81-711b-4b03-a678-193377494259): CONTINUE — 390/768 OK; P1 `name` column badge clip at 1280 → `minWidth: 96`. First 1280 was splash — wait for grid/footer before shot.
- **base-info** [critic](d4c3f602-b6a7-4fcb-a71c-810f6f4fa6a9): CONTINUE — tree action buttons `h-5` on compact; verify `innerWidth` after emulation+navigate.
