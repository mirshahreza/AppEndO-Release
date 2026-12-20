# appendo-ui — run learnings, all modes (append-only)

Started as the responsive pass diary (entries before 2026-12-19 were written under the old `appendo-qa-ui-responsive-pass` skill).

Agents **append** a dated block after every engagement that ended with critic **CONTINUE** or operator feedback. Then **promote** durable rules into the mode file (`modes/<mode>.md`) so the next run starts smarter.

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

### 2026-12-20 — #116 step 6 burn-down: server-functions (review mode)
- **R1 CONTINUE → table:** §8 names this page; the card grid became `AppTableGrid` (Name · Method · Path · Source · Tags · Updated · `AppGridRowActions`) with compact cards on phone. Row actions carry `title` = "Settings for {name}" so names stay unique per row (tests look them up by that label).
- **Shared defects found on one page, fixed once:** (1) embedded `AppRouteLoading` drew an empty panel on every Studio lazy route — `data-portal-route="studio"` disabled the AppEnd mark with no portal logo to replace it; (2) the feedback FAB sat on the phone paging footer of every grid — lifted above the footer band; (3) the `ToolbarSearchInput` clear slot drew an empty bordered box.
- **Trap:** toggling a `UiInput` `endContent` between undefined and an element changes the field's structure, remounts the `<input>`, and the blur never reaches React — `useSearchInputFilterBehavior` then stays "focused" and ignores external resets (Clear filters). Keep adornment slots mounted; hide them with classes.
- **Culture:** the dev DB keeps a stored copy of culture strings; a source fix to an existing key may not show on desktop until the stored bundle refreshes. New keys show at once (they fall back to the bundle).
- **R2 → R3:** `.page-toolbar-actions-cluster` scrolls horizontally (`overflow-y: hidden`), so the toolbar ⋯ menu was clipped to its 32 px band on every desktop toolbar; it now renders fixed in a portal with the `data-overlay-*` motion props (without them the panel stays half transparent). Wide split buttons belong in ⋯; `maxVisible` on row actions counts the ⋯ slot; the last (actions) column needs `gridActionsColumnWidthForOverlayLastColumn`.
- **R3 → R4:** a column `textDirection: 'ltr'` makes the whole column LTR in RTL, header included (header and data hug the physical left). Isolate LTR values with `dir="ltr"` spans in the cell instead. A critic read the rotated pager chevrons as wrong — check computed `rotate` before patching.
- **R4 (verification, CONTINUE on copy only):** Persian used two terms for built-in (filter vs badge) and a verb for the Updated noun — fixed in source; the dev runtime still served the stored strings, so the ledger row stays open until a fresh capture shows them.

### 2026-12-20 — #116 step 6: users (review mode, STOP in round 3)
- **R1:** "—" placeholders in empty columns read as a stray unlabeled column — render nothing. Grid dates default to `align="center"`; under start-aligned headers pass `align="start"`. A caption under the avatar that repeats the Account column is noise — show it only when it names something else.
- **R2:** widths: with two unconstrained columns (Account + Profile) the leftover splits and both truncate. Fix one (Profile) so the other takes the slack, then check `table.scrollWidth <= parent.clientWidth` — a 13 px overflow hid the row actions behind a horizontal scrollbar.
- `ToolbarFilterSelect` multi hosts carry `2xl:w-[20rem]`; a page width override needs its own `2xl:` class.
- Culture bundles are generated: after a merge, run `npm run codegen:culture-bundles` instead of hand-resolving conflict blocks (the codegen test checks order).
- Ledger evidence must be `.png` (convert the jpg captures).

## 2026-12-20 — roles (review, #116 step 6)

- R1 CONTINUE: untranslated toolbar/grid copy, a bordered count chip inside the action cluster, a loud labeled Refresh on phone, a heavy bold-mono ID outweighing the name, tiny tinted name badges. Fix: translation keys, the shared `ToolbarActionGroupWithRefresh` (refresh icon-only, folds on compact), the count as a quiet `<bdi>` footer line under the grid, a muted 12px ID, the name as plain 12px mono text.
- R2 CONTINUE (P0): the row Edit icon was invisible. The cause was not contrast: the actions column used `gridActionsColumnWidth` on a self-scrolling grid, so the overlay inset ate a slot and the first icon was clipped by the `truncate` wrapper. Check `document.elementFromPoint` on every row action; on the last column of AppTableGrid always use `gridActionsColumnWidthForOverlayLastColumn` (same lesson as server-functions; worth a guard).
- The critic flags phone card per-row action differences and shared toolbar sizing every round: put the shared rules in the brief up front.
- R3 STOP.

## 2026-12-20 — libraries (review, #116 step 6)

- R1 CONTINUE: amber BUILTIN chip on all 138 rows, "--" in every Requested-by cell, hardcoded English labels, `@scope/name` flipped to `scope/name@` in RTL, desktop showed only the trash icon (the actions column again used `gridActionsColumnWidth`, so the first icon was clipped), and delete/upgrade offered on platform-provided rows.
- Fix: neutral built-in badge with the `grid.filter.builtInYes/No` label (colour only for the exception), empty cells left blank, `dir="ltr"` on the identifier span (not the column), the overlay last-column width, and no row actions on core rows (same set on every tier).
- R2 STOP. Third surface with the clipped-first-action bug: every list still on `gridActionsColumnWidth` for its last column likely has it.

## 2026-12-20 — record-events (review, #116 step 6) — not passed

- R1 CONTINUE: hardcoded English headers and card labels, Latin data truncating at opposite ends per culture, an RTL time flipped to "time date", "— → —" on every agent row, a green "success" badge on every row, no Filter on phone (the shared `ListFilterToolbarControl` hides on phone by default, but this page has no inline filters, so pass `visibility="always"`), and ir `columns.common.actor` = «هنرمند» ("artist").
- Fix: `dir="ltr"` **inline-block** spans for Latin data (a `block` span sits on the wrong side in RTL cells), one "—" marker, success stays quiet and only denied/failed get a badge beside the kind, the overlay last-column width.
- R2: the table was 1261px in a 1029px container. Measure `scrollWidth` vs the parent after every width change; folding a low-information column (Outcome) into another freed the room.
- R3 CONTINUE: one P1 (the view icon moved when the HTTP-log action was missing). Keep conditional row actions as disabled slots, never drop them. It was fixed and DOM-verified after the third round, so the ledger row stays pending until a fresh critic returns STOP.
- Product question for the owner: agent.event rows have no field change, so the list says nothing about them; show a payload summary?

## 2026-12-20 — server-functions (verification rounds after the ir strings refreshed)

- The standard card already shows the first three data fields (title, subtitle, first field) without labels; `role: 'meta'` moves a column into the *labelled* block. To save a card row, hide a low-value field per tier (`phoneRole: 'hidden'`), never switch to `meta`.
- A fresh critic at each round keeps finding new taste items (round 6 brought three new P1s after round 5's were fixed). Past the 3-round cap, ship the fixes, keep the row pending and write the rest down for the owner.

## 2026-12-20 — in-app-notifications (review, #116 step 6) — passed r2

- R1 CONTINUE: every key of this page lacked fa/ar (only en existed), so `ir` showed English. Grep the overlays for a page's keys first: a missing key falls back to English silently.
- The dev DB stores a copy of culture strings; restarting the dev server (`preview_stop` + `preview_start`) reloads them, so new keys show in `ir` without touching the DB.
- Unread state: carry it on the title weight (semibold vs regular) with a small dot, not on a bold State column.
- The desktop list search box is narrow: a placeholder longer than about 22 characters is cut off; keep it short ("Search notifications").

## 2026-12-20 — logs (review, #116 step 6) — passed r2

- The row action was a raw `<button>` in an actions column 26px wide, so it was clipped out of sight. Use `AppGridRowActions` with `gridActionsColumnWidthForOverlayLastColumn(n)`.
- Colour only the levels that need attention (WARN/ERROR badges); INFO in a blue badge on every row is noise.
- Phone card order: the standard card shows title, subtitle and the first field unlabelled. For a log, use the function as title, the time as subtitle and the level as the first field (priority -10).
- The Vite watcher sometimes misses edits to modules loaded through `/@fs/…` (features/logs). If a fetch of the module still shows the old code, restart the dev server.
- ir mistranslations found: «سیاهههای مربوط به کنترل» (Control logs), «متن نوشته» (Context), «عملکرد» (Function).

## 2026-12-20 — chat-history (review, #116 step 6) — passed r3

- The phone card had no actions because the grid was not given `getCardRowActions`. When the actions column becomes `AppGridRowActions`, pass the same item list to the card.
- When ten columns don't fit the 150px audit-date rule, drop the less useful date from the table (Created is in the view dialog) rather than shrink both dates.
- A figure with a unit or a neutral prefix ("~5.8k") inside RTL text needs its own `<bdi dir="ltr">`. JPEG captures blur a small "~", and one critic misread its side. Measure with `Range.getBoundingClientRect` and give the critic the numbers and a 4x crop.
- ir mistranslations found: "Deleted by user" as «این آگهی…» ("this ad…") and «کاربر حذف شد.» ("the user was deleted").
- Shared P2, not fixed: a card value takes the column's alignment (`text-center` dates sit in the middle of the card row).

## 2026-12-20 — client-diagnostics (review, #116 step 6) — passed r1

- The page was a raw stub: its own h1 repeating the shell title, an outline Refresh button, text lists, hardcoded English. Rebuilt it on the standard list pieces: `ListPageShell`, `ToolbarActionGroupWithRefresh` and one `AppTableGrid`.
- Two report lists with different shapes become one table with a Kind badge, newest first. That is simpler than two sections, and the empty, loading and error states come for free.
- When only the empty state can be captured, cover the row logic with a unit test, not fake rows.
- The sidebar label comes from `nav.<pageKey>`; a missing key shows the English registry label in ir.
- Ledger gap: `discoverRouteSurfaces` reads only `src/config/platform-registry/route-bindings`, but this route's binding is in `workspace/platform-registry/route-bindings/213.json`, so the page has no ledger row. The STOP evidence is in `workspace/ui-review/screenshots/client-diagnostics/`; record it once the ledger finds the route.

## 2026-12-20 — dashboard / Studio home (review, #116 step 6) — passed r3

- The masonry animated card moves (200ms) while widget heights were still changing during load, so cards slid over each other for about 1s. Fix: no move animation until the first layout has been quiet for 600ms (`DASHBOARD_FIRST_LAYOUT_SETTLE_MS`). Check it by sampling `getBoundingClientRect` every 80ms from reload and counting overlapping pairs.
- A badge that repeats the widget's own meaning on every row ("Assigned to you" in "My inbox") is noise. Show it only for the exception buckets.
- The ir dashboard copy was largely machine-translated nonsense («سلامتی سیستم آگهیش», «پست یاخفیف شده.», «احساسی عادی داشتم.», «حذف کدکوتاه»). On every page, read the Persian strings, not only check that keys exist.
- When a critic reports an RTL icon direction from a JPEG, check the computed `rotate` and the path points through `getScreenCTM` before changing anything. Here `rtl:rotate-180` was already working.

## 2026-12-20 — api-talk (review, #116 step 6) — passed r3

- About 118 visible strings were hardcoded English (rule 17). For a page that size, hand the mechanical key conversion to a subagent with a precise brief: files, key prefix, en/fa/ar files, what stays literal. Then read the Persian output yourself before the critic sees it.
- `MonacoEditorPanel` now has `dir="ltr"` on its wrapper. Without it, an RTL page mirrors Monaco and hides the gutter. This fixes every code editor (Server Functions, SQL Console, …).
- A split workspace that collapses its tree to a chevron sliver on phone is a P0 (unreachable primary task). Use the ui-responsive §Master–detail stack: `flex-col`, tree `max-h-[45%] w-full border-b`, no split handle.
- A meta line made of bare figures ("309 ms · 2 B · Sent GET · body 0 B") is ambiguous. Label each part, and say when a part belongs to the request rather than the response.
- Guards count new `text-[11px]` and neutral literals per file. In edited files, use `text-xs` and the `neutralTones` constants.

## 2026-12-20 — appearance (review, #116 step 6) — passed r2

- The `ir` bundle.ts can itself hold English fallback values (41 appearance keys). "The key exists in ir" is not enough. List the keys whose ir value has no Arabic-script character, then override them in `locale-extensions-a.json`.
- A header description that names things not on the page ("atmosphere tokens") is a copy defect. Make it describe what the page actually holds.
- Take ir captures only after the restart that loads new culture strings. One stale capture cost a critic round.
- When a critic reads "disabled-looking" switches from a JPEG, compare the computed styles and send an unscaled crop instead of changing the code.

## 2026-12-20 — cache (review, #116 step 6) — passed r1

- Culture overlays are applied in file order, and `locale-operations.json` / `locale-pageGuide.json` win over `locale-extensions-a.json`. Before writing a fix, check which file already holds the key. Otherwise the fix never shows. To keep one source, move the value into the winning file.
- The `ACTION_*` width constants in a feature (2 × 20px + separator) hid the first row action completely. Replace them with `gridActionsColumnWidthForOverlayLastColumn(n)` + `AppGridRowActions` + `getCardRowActions`.
- A tsc error in the feature (`page.handleGridScroll` was undefined) meant infinite scroll never fired. Read the feature's own tsc lines during review, not only the total count.

## 2026-12-20 — jobs / Background Tasks (review, #116 step 6) — passed r3

- A status radio row with 6 options wraps inside the one-row toolbar (`h-14`) and gets clipped. In a narrow pane use `ToolbarFilterSelect` with `allOptionPrefixWithAriaLabel={false}`; without that, the "Filter by status:" prefix truncates the value.
- In a narrow master pane, pin the row-actions column (`layout.pinned: 'right'`, which is inline-end) so it stays visible when the grid scrolls sideways.
- A border on a sticky cell does not move with the cell in a `border-collapse` table. The shared pin style now uses an inset box-shadow, with its sign flipped by `--app-table-grid-pin-edge-sign` in RTL. Verify the edge with computed styles and a crop, not by eye.
- Phone RTL: a `rtl ? rail-first : runs-first` DOM order also flips the stacked order on compact. On compact, always put the main list first.
- Culture fixes: check which `locale-*.json` already holds the key; the last file in alphabetical order wins. Helper: `setkeys(culture, mapping)` writes the value to the owning file.

## 2026-12-20 — data-sources (review, #116 step 6) — passed r2

- The whole feature had hardcoded English. Hand the string-to-key conversion to a subagent (keys plus en/fa/ar) and do the visual fixes after it finishes, so the two of you never edit the same file.
- If an action appears only on hover (`opacity-0 group-hover`), touch users cannot reach it. Card actions belong in the footer through `AppGridRowActions`.
- A fixed `min-h-[…]` on a form section, sized for a layout that no longer exists, leaves an empty band in the dialog. Let the dialog grow instead.
- Create split buttons: `label` from lg, icon-only below lg (`isCompactChromeTier`), with `intent="create"`.

## 2026-12-20 — sql-console (review, #116 step 6) — passed r3

- Put the editor's primary action (Run) inside `ToolbarActionGroup` as the last `always` action. Kept outside the group, the 5-action cap doesn't count it and the bar shows 6.
- `ToolbarActionGroup` now takes a `group` field: Undo/Redo and Excel/CSV move into ⋯ together, so trimming never leaves half a pair on the bar.
- The shared ⋯ menu had `align:'end'` with no flip, so in RTL, with ⋯ at the left edge, it opened off screen. It now uses `flip: true` + `panelRef`. Check this at least once for any start-side button with a menu.
- `PAGE_TOOLBAR_SINGLE_ROW_CLASS` is `flex-col` on phone (filters above actions). An editor toolbar with no filters needs `flex-row` so it stays on one row.
- Don't mirror media glyphs (Play) in RTL; do mirror direction glyphs (Undo/Redo, Chevron).
- A collapsed sidebar on phone is stored in localStorage and carries over to desktop width in the same browser. Clear the key before taking desktop shots.

## 2026-12-20 — page-comments (review, #116 step 6) — passed r2

- A two-pane page with a fixed `w-[28rem]` side pane breaks on phone: the side pane takes the whole width and the list shrinks to a few pixels. Below lg, let the panes take turns (`max-lg:hidden` based on selection).
- With no data, hide the "select an item" pane and show a single centered first-use empty state: icon, title with no period, and a hint that names the next step.
- Empty-state copy must name the real entry point. The critic caught "header" when the comment button is in the toolbar. Check the component the hint describes.

## 2026-12-20 — Feedback Inbox (`/studio/feedback`)
- A `UiSelect` with an `<option value="">` "All…" option renders blank; toolbar filters use `ToolbarFilterSelect` with `allLabel`.
- The pane's real viewport can be wider than the screenshot (1656 shown as 1207): an `xl:`-only rule was active. Measure `innerWidth` before reasoning about breakpoints.
- Toolbar overflow at lg: measure the last filter's edge against the action cluster in JS; demote secondary chrome (count → `max-xl:lg:sr-only`, rarely-set filter shown only while set) before shrinking primary filters.
- Empty states on filtered lists carry the next step: Clear filters when any are set, else widen the scope.
