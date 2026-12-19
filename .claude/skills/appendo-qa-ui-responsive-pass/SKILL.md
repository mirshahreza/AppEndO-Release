---
name: appendo-qa-ui-responsive-pass
description: >-
  Responsive QA loop for AppEndO: browser capture at phone/tablet/desktop,
  a different-model subagent critiques screenshots against ui-responsive,
  parent patches P0/P1, recaptures until critic says STOP. Covers list
  toolbar/filter tiers, page-toolbar h-14 lock, scroll-linked toolbar collapse (first down tick hides, any up tick shows, listPageToolbarScrollChrome.ts).
  Use for موبایل فرندلی, responsive pass, تبلت, viewport, toolbar overlap,
  filter bar, @appendo-qa-ui-responsive-pass. Never ship responsive fixes without
  screenshot critic rounds. Do NOT use for appendo-qa-ui-visual-pass (aesthetics-only)
  or optimization axes. Do NOT self-critique layout with the parent model.
---

# UI responsive pass

Close the review loop **inside this session**. **Capture is yours. Critique is a different model. Patch is yours again.**

The operator must **not** be the first person to open a phone emulator and discover breakage. **Every change batch** ends with fresh screenshots and a **critic subagent** verdict before you call the page done or move on.

Do **not** self-critique layout from memory or from reading JSX. The model that patched the page will rationalize it. **Every round** launches a critic with **image attachments**.

Standards: [`docs/standards/ui-responsive.md`](../../../docs/standards/ui-responsive.md) + one surface shard (`ui-grid`, `ui-toolbar`, `ui-dialog`, `ui-inspector-rail`, feature shard).

This pass is **adaptation** (reachability, tiers, patterns). Optional follow-up: `appendo-qa-ui-visual-pass` on desktop polish — separate skill.

**Before Round 0:** skim §Design-system lens below (Material 3 + Fluent 2 distilled). AppEndO rules **win** on conflict (shell lock, `viewportTokens`, Base Components).

**Run memory:** [`LESSONS.md`](./LESSONS.md) (append after each non-STOP engagement). **Promote** repeated lessons into this file the same session — do not wait for the operator to ask.

---

## Background capture (multi-viewport, resume-safe)

Phone / tablet / desktop stills **without** critic in the runner:

```bash
set RESPONSIVE_PAGE_KEY=users
node workspace/ui-responsive-pass/run-responsive-capture.mjs
# full studio queue (overnight):
node workspace/ui-responsive-pass/run-responsive-studio-queue.mjs
```

Progress: `workspace/ui-responsive-pass/progress.json` · PNGs: `workspace/ui-responsive-pass/screenshots/`  
Full studio sweep: loop `ROLLOUT.md` routes with env vars or extend the runner queue.  
Critic + patch loop stays **agent-driven** after each capture batch.  
[`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md)

---

## Continuous improvement (required — automatic)

Human teams get better each iteration; this skill must too. **The operator must never need to remind you** to record lessons or upgrade this file — that is part of every round, not a separate request.

### Auto skill upgrade (same session, same agent)

| Trigger | Mandatory actions (in order, before the next capture or handoff) |
|---------|---------------------------------------------------------------------|
| Critic **CONTINUE** | 1) Patch P0/P1 → 2) **Append** [`LESSONS.md`](./LESSONS.md) → 3) **Edit `SKILL.md`** if any lesson changes procedure, checklist, critic prompt, or defect ranks → 4) Recapture |
| Critic **STOP** | 1) **Append** one-line LESSONS if residual P2/product notes → 2) **Scan** LESSONS for “Promoted: no” or missing promotion → **promote** into SKILL now |
| Capture/tooling surprise | Append LESSONS **immediately** (even mid-round); promote before critic if it affects capture protocol |
| Operator feedback (any) | Append LESSONS + patch SKILL when it is procedural (not a one-off page hack) |
| Same mistake **twice** | Add a **hard gate** under §Capture protocol, §Design-system lens, or §CRUD playbook — do not only log in LESSONS |

**Promotion rule:** If a lesson would help the *next* page or *next* critic round, it belongs in **`SKILL.md`**, not only LESSONS. LESSONS is the diary; **SKILL is the executable contract**.

Do **not** skip LESSONS or SKILL edits because the operator committed, said “continue,” or moved to the next page — the next engagement inherits both files.

**Finish gate:** Do not tell the operator the pass is done until LESSONS is current for this engagement **and** SKILL reflects any promoted gates from this session.

---

## Rollout strategy (operator question: all at once vs piecemeal?)

**Default: platform primitives first, then one page per critic loop — not whole studio in one run.**

When the operator asks for **whole-application** improvement, **never** only patch the active route:

1. **Platform sub-loop (same session, before or between pages):** fix shared hosts (`ToolbarFilterSelect` / `ToolbarSearchInput` tokens, `page-toolbar-filters-cluster` / `index.css` h-14 pairing, filter bar **tiers** §List toolbar, `useCollapsingListToolbar` when adding scroll behavior, `ToolbarActionGroupWithRefresh`, `AppGridRowActions` card density, `ListFilterToolbarControl` visibility, `AppTableGrid` `compact.tablet.cardsPerRow`, shell studio-tools `lg+` policy). One primitive fix must lift **every** consumer.
2. **Wave pages:** apply only **residual** page-specific gaps after primitives; each page still gets capture → critic → patch → recapture until STOP.

| Approach | When |
|----------|------|
| **Platform + one page / route** (recommended) | Primitives → baseline capture on anchor page → critic → patch → recapture until STOP; then next wave page. |
| **Wave (3–5 related pages)** | Same loop **per page** in sequence (e.g. all CRUD lists). Do not skip critic between pages. Max one wave per session unless operator extends. |
| **Full studio sweep** | Only as **audit**: critic on many pages **without** patching in the same run; produces a backlog. Implementation stays **platform primitives + one page at a time** with the full loop. |

**Full studio queue:** maintain status in [`ROLLOUT.md`](./ROLLOUT.md) — every admin route gets **STOP** in order; do not ask the operator which page is next.

Suggested wave order (backlog):

1. CRUD lists (Users, Packages, …) — grid + toolbar.
2. Master–detail (File Manager, Git) — split stack.
3. Nested editors + inspector (Idea Foundry, …) — compact stack.
4. Heavy workspaces (Data Studio, designers) — feature shard + canvas rules.

Do not “implement the whole skill” in code across the repo and ask the operator to visually QA.

---

## Design-system lens (Material 3 + Fluent 2)

Industry systems agree on **reflow over horizontal pan**, **one nav metaphor per width band**, and **larger touch targets on compact**. AppEndO already encodes most of this in `ui-responsive.md` — this section is what the **critic** must apply on screenshots (in addition to the shard).

### Width bands (do not invent new breakpoints)

| Lens | Compact | Medium | Expanded+ |
|------|---------|--------|-----------|
| **Material 3** | &lt;600dp | 600–839 | ≥840 (rail/drawer) |
| **Fluent 2** | &lt;640 (`large` class tops at 1023) | 640–1023 | ≥1024 `x-large` |
| **AppEndO QA** | **390** capture (`phone` ≤399) | **768** capture (`tablet` 400–1023) | **1280** capture (`desktop`+) |

Shell policy follows **AppEndO 1024** (`lg`), not M3 840dp, unless the operator changes the geometry lock.

### Critic checklist — Material 3

- [ ] **Navigation:** Below `lg`, only **modal overlay drawer** + scrim — no docked rail, no hover-only section flyouts ([M3 navigation drawer](https://m3.material.io/components/navigation-drawer/guidelines)).
- [ ] **Reflow:** Primary task reachable without **page-level** horizontal scroll ([WCAG reflow](https://www.w3.org/WAI/WCAG21/Understanding/reflow.html)); tables/maps/canvas are exceptions inside their region.
- [ ] **Lists on compact:** Prefer **cards or single column**, not a shrunk desktop table ([M3 adaptive layout](https://m3.material.io/foundations/layout/layout-overview/adaptive-design)).
- [ ] **Long tasks on compact:** **Near-fullscreen** dialog/wizard — not a floating card with huge margins ([M3 compact communication patterns](https://m3.material.io/foundations/layout/breakpoints/overview)).
- [ ] **Do not demand** a M3 **bottom navigation bar** — studio IA is deep; hamburger drawer is correct.

### Critic checklist — Fluent 2

- [ ] Name the fix technique: **reposition** (stack→row), **reflow** (columns), **show/hide** (visibility props), **re-architect** (stack inspector / master-detail), **resize** (search width, margins) — [Fluent layout](https://fluent2.microsoft.design/layout).
- [ ] **Progressive disclosure by width:** secondary metadata hidden on compact cards is OK if primary task + identity remain ([Fluent show/hide](https://learn.microsoft.com/en-us/windows/apps/design/layout/responsive-design)).
- [ ] **Touch spacing:** adjacent icon controls on compact should have **≥8px** separation; sole-path actions **≥24px** (WCAG AA), **≥32px** on card footers per `ui-grid` ([Fluent accessibility / spacing](https://fluent2.microsoft.design/layout)).
- [ ] **Minimum width:** layout should survive **360px** (AppEndO); flag breakage at 320 as P2 unless operator targets it.

### Critic checklist — AppEndO overrides (always)

- [ ] `viewportTokens` / `isCompactChromeTier` / `isOverlayNavTier` — no ad-hoc `md:` nav forks.
- [ ] Admin-shell **geometry lock** — no “fix” that changes header height, rail width, or logo metrics.
- [ ] **Studio tools** — `lg+` in `ShellHeaderPageActions` only; absent from compact header utility cluster.
- [ ] Base Components only; English copy; overlay motion via shared tokens.

### When critic ranks defects

| Industry signal | Typical rank |
|-----------------|--------------|
| Page body horizontal scroll / clipped primary CTA | **P0** |
| Table list on phone without cards; dialog not compact-fullscreen; docked rail &lt;1024 | **P0** |
| Toolbar icon wall without overflow; inspector side-by-side &lt;lg; card ⋯ &lt;24px on only path to delete/edit | **P1** |
| Tablet toolbar 4-row stack when reflow could share a row; weak avatar contrast; desktop screenshot not verified | **P2** (note technique: reposition/reflow) |
| Filter/control **overlapping** another toolbar control or **painting over the grid header** on `lg+` | **P0** (broken `page-toolbar` + h-14 lock — see §List toolbar) |
| Desktop 1280 shot taken while grid still shows **Loading…** only | **P1** (invalid STOP — recapture after data) |

---

## List toolbar, filter bar, and scroll chrome (canonical)

Shard prose: [`ui-toolbar.md`](../../../docs/standards/ui-toolbar.md) · [`ui-responsive.md`](../../../docs/standards/ui-responsive.md) §List page scroll chrome · `src/index.css` (`.page-toolbar`).

### Why toolbars “fall on each other” (do not re-break)

On `lg+`, `index.css` locks **`.page-toolbar`** to **`h-14` (3.5rem)**. A **second filter row** or **wrapped** filters inside a child capped at **`max-height: 2rem`** will **clip** and **paint over the grid** (Person type dropdown on table headers). Fixes are **platform**, not per-page margin hacks.

| Anti-pattern | Correct lever |
|--------------|---------------|
| `flex-wrap` on `PAGE_TOOLBAR_SINGLE_ROW_CLASS` at `lg+` | **Never** — one logical row; use filter tiers + `wide-only` + horizontal scroll **inside** filters cluster |
| Second desktop filter row without multi-row shell | **`PAGE_TOOLBAR_MULTI_ROW_CLASS`** + `page-toolbar-multi-row` only when product truly needs 2+ rows (tabs + filters) |
| Generic `.page-toolbar > .flex { max-height: 2rem }` on filters | **`page-toolbar-filters-cluster`** vs **`page-toolbar-actions-cluster`** (actions stay 2rem; filters `nowrap` + `overflow-x-auto`) |
| Fixed `20rem` Roles select beside docked sidebar ~990px content | **`TOOLBAR_FILTER_SELECT_MULTIPLE_HOST_CLASS`**: narrower `lg`–`xl`, full width **`2xl+`**; action labels **`2xl+`** (`TOOLBAR_ACTION_LABEL_CLASS`) |
| `w-full` on filters cluster at `lg+` beside `flex-1` | **`lg:w-auto lg:flex-1 lg:basis-0`** on `PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS` + `index.css` **grid** `minmax(0,1fr) auto` on `.page-toolbar:not(.page-toolbar-multi-row)` — flex-only layout lets shrink-0 filters paint under actions (P0) |
| Raising actions `z-index` over filters | **Never** — fix column width (grid) + in-cluster scroll |
| `listPageToolbarCollapsedClass` on toolbar `className` | **Broken** — always `ListPageToolbarScrollRoot` / `Host` + `collapsed={listToolbarCollapsed}`; hook `useListPageToolbarScroll` + grid `onScroll` (or `ListPageColumn` + `AppTableGrid` context merge) |

### Filter bar tiers (fundamental model — every CRUD list)

Apply in order; do **not** add every column to the toolbar.

| Tier | What | Where | Visibility / width |
|------|------|--------|-------------------|
| **1 — Primary inline** | `ToolbarSearchInput` + 1–2 high-cardinality `ToolbarFilterSelect` / small checkbox groups | Start of `PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS` | Search: `TOOLBAR_SEARCH_INPUT_HOST_CLASS`; selects: host tokens in `surfaceClasses.ts` |
| **2 — Secondary inline** | Low-priority enumerations (e.g. Person type) | After tier 1, before List Filter | **`visibility="wide-only"`** (`viewportTokens` tier `wide` ≥1280) — not `hide-phone` when it forces crowding at `desktop` |
| **3 — Structured predicates** | Nested AND/OR WHERE | **`ListFilterToolbarControl` last** in filters cluster (`separatorBefore` when preceded) | `hide-phone` default; summary = header 2 (`ListFilterSummaryBand`) |
| **4 — Column granularity** | Per-column sort/filter | **Grid headers only** | Never duplicate in toolbar |

**Compact (`phone` / `tablet`):** stack filters then actions (`PAGE_TOOLBAR_SINGLE_ROW_CLASS` `flex-col`); `ToolbarActionGroupWithRefresh` for create + ⋯ + refresh.

**Desktop (`lg+`):** filters cluster **`lg:flex-nowrap`**; if horizontal budget is tight, **scroll inside** `.page-toolbar-filters-cluster` — do **not** wrap to a second row.

**Platform sub-loop** must include this contract when touching any list toolbar (Users, Packages, Logs, `CrudSet` filter bar).

**Visible horizontal scrollbar in the `h-14` toolbar band (desktop):** never ship — `.page-toolbar-filters-cluster` may scroll when cramped but scrollbars are **hidden** (`index.css` + no duplicate `overflow-x-auto` on the cluster token). Recapture Server Functions / Users at 1280 after toolbar CSS changes.

### Catalog / list card chrome (operator reference: Server Functions)

Canonical prose: [`ui-grid.md`](../../../docs/standards/ui-grid.md) §**List card chrome (unity)**.

- **Outer shell (every list, phone + tablet):** `APP_TABLE_GRID_CARD_CLASS` — raised tile (border + `shadow-sm`); **never** borderless “flat list” on `max-lg`.
- **Gutter:** `LIST_PAGE_CARD_GRID_GUTTER_CLASS` on `DevelopmentCatalogCardGrid` and `appTableGridCardListClass`. **Virtualized** compact lists (≥25 rows): outer `LIST_PAGE_CARD_GRID_INSET_CLASS` + inner `relative` host, `useVirtualizer({ gap: LIST_PAGE_CARD_GRID_GAP_PX })` — absolute card rows ignore flex `gap` and parent `px-3`.
- **Inner A — catalog:** `DevelopmentCatalogCard*` (`FunctionListSidebar.tsx`).
- **Inner B — CRUD record:** `AppTableGrid` compact standard layout (Users) — same outer tile; trim fields via `card.phoneRole` / `hideBelow`, not a different frame.
- **Phone:** **1 card per row** only (locked); same outer tile as tablet — no mobile “flat list” variant.
- **SF vs Users:** inner layout differs (catalog footer vs record fields); outer `APP_TABLE_GRID_CARD_CLASS` must match.
- **Not flattening:** `auto` → table at `lg+` is a presentation switch, not removing card chrome on phone.

### Scroll-linked page toolbar (list pages)

**Pattern:** Material 3 collapsing top app bar · Fluent scroll-linked chrome · iOS Safari (hide on scroll down, show on scroll up).

| Chrome | Scroll down into grid | Scroll up / near top (≤24px) | Admin shell |
|--------|------------------------|-------------------------------|-------------|
| Page toolbar (filters + create) | Collapse | Expand | **No change** (geometry lock) |
| `ListFilterSummaryBand` | Keep visible when active | — | — |
| `GridPagingFooter` | Default sticky at grid bottom | — | — |

**Implementation (reuse on every full-height list):**

1. `useCollapsingListToolbar` (`src/shared/lib/useCollapsingListToolbar.ts`) — attach to the **grid body** `onScroll` (chain with paging/infinite handlers).
2. `listPageToolbarCollapsedClass(collapsed)` on the **page toolbar** host (`listPageToolbarChrome.ts`).
3. Reference: **`UsersPageView`** / **`useUsersPage`** / **`UserFilterToolbar`** (`listToolbarCollapsed` prop).

Do **not** collapse admin-shell header or sidebar for responsive passes. Do **not** hide Create/Refresh on compact tiers without `ToolbarActionGroup` overflow (phone/tablet already fold refresh into ⋯).

**Capture (optional matrix row F):** at 1280, scroll grid **~200px down** → screenshot showing toolbar collapsed or hidden; scroll up → toolbar visible again.

### Critic must flag (toolbar / filters)

- [ ] **1280:** Filter, List Filter, and create actions **do not overlap**; no filter control sits on the **table header** band.
- [ ] **1280:** Grid shows **data rows** (not only loading) before desktop STOP.
- [ ] **390:** Card footer primary is **`cardLabeled`** task (edit), not Login As, when both exist (`AppGridRowActions` orders `cardLabeled` first).

---

## Critic subagent (required — never skip)

Critique is the gate. **No patch round is complete without a critic pass on new screenshots.**

Each round:

1. **Interact** in the browser (nav, hamburger, filter, dialog, scroll rail).
2. **Capture** stills — see §Capture matrix. Save files; keep paths.
3. Launch **`Task`**:
   - `subagent_type`: `generalPurpose`
   - `model`: `claude-opus-5-thinking-high` — always first. Not `inherit`. Not the parent model.
   - `file_attachments`: **all** screenshot paths for this round (label filenames by viewport/state in the task prompt).
   - `run_in_background`: `false`
4. Critic **must not edit code**. Returns punch list only.
5. Parent implements **P0 + P1** from that list only.
6. **Recapture** and launch a **fresh** critic (do not resume the old thread — it saw stale UI).

Fallback if slug rejected: `gpt-5.6-sol-medium`.

**Never** use `inherit`, parent model, `composer-2.5`, `composer-2.5-fast`, `cursor-grok-4.6-high-fast`, or `glm-5.2-high` for critique.

### Round 0 (baseline — before first patch)

If the page was not verified this session:

1. Capture full matrix at **current** code (no edits yet).
2. Run critic → punch list.
3. Only then patch P0/P1.

If operator asked to fix a **known** defect, still capture baseline once so critic and operator share “before” evidence.

### Critic prompt (verbatim shape)

Tell the subagent:

- You did not build this UI. Review **attached screenshots** as a senior product engineer on a dense admin tool at **multiple viewports**.
- Canonical rules: `docs/standards/ui-responsive.md` + the surface shard named in the task.
- Checklist: overlay nav &lt;1024 (no docked rail in shots); toolbar stack on compact; **desktop toolbar** single h-14 row — no filter overlap with actions or grid header (§List toolbar); filter bar **tiers** not every column inline; grid cards on phone/tablet; dialog near-fullscreen on compact; master-detail stack; inspector **stack** below lg (no Details tab hiding metadata); no page-level horizontal scroll; primary task reachable; optional scroll-down toolbar collapse on list pages.
- **Design-system lens (this skill §Design-system lens):** Material 3 reflow + modal drawer; Fluent reposition/reflow/show-hide/re-architect; WCAG 2.5.8 / 8px spacing on compact icon clusters; AppEndO overrides (1024 rail, studio tools lg+).
- AppEndO locks: Base Components, `viewportTokens` / `isCompactChromeTier`, no admin-shell geometry edits, English copy.
- Write **only defects**, ranked **P0 / P1 / P2** per table below.
- No praise, no IA/API rewrites.
- End with **STOP** if no P0/P1; else list fixes needed.
- Return exactly the punch-list template.

### Punch-list template (internal)

```
Viewport notes: (which files are 390 / 768 / 1280 / states)

P0
- …

P1
- …

P2 (ignore this round)
- …

Verdict: STOP | CONTINUE
```

Parent **must not** edit until this list exists (round 0 or post-patch round).

---

## Defect ranks

| Rank | Ship block? | Examples |
|------|-------------|----------|
| **P0** | Yes | Body horizontal scroll; clipped shell/dialog; primary action only on desktop; docked sidebar or hover flyout visible &lt;1024; full table list on phone without cards; create/save unreachable on tablet; nav drawer broken; **toolbar filters/actions overlapping** or **filter chrome over grid header** at `lg+` |
| **P1** | Yes this pass | Wrong grid `presentation`; toolbar icon wall on compact without overflow; inspector side-by-side or Details tab &lt;lg; master-detail not stacked; compact dialog not near-fullscreen; `minViewport: desktop` on studio route; broken safe-area/header title row; card-footer ⋯ or sole icon action **&lt;24px** or **&lt;8px** from sibling on compact (Fluent/WCAG); fix via **named technique** (reflow, show/hide, reposition) not random margin |
| **P2** | No | Minor spacing, copy, motion taste |

Empty or **P2-only** → critic says **STOP** for that page. Do not invent work.

---

## Parent role

### Browser (required)

Use **cursor-ide-browser** MCP: `browser_navigate`, `browser_click`, `browser_snapshot`, **`browser_take_screenshot`**, **`browser_cdp`** (`Emulation.setDeviceMetricsOverride`).

Set viewports explicitly:

| Profile | CSS px (width × height) |
|---------|-------------------------|
| Phone | 390 × 844 |
| Tablet | 768 × 1024 |
| Desktop | 1280 × 800 |

Lock zoom 100%. For RTL, repeat phone with culture/RTL if the page is direction-sensitive.

### Capture protocol (hard gates — Users pass learnings)

**File names:** `{pageKey}-r{round}-{width}-{state}.png` (e.g. `users-r1-390-nav-open.png`). **Never** reuse a filename across rounds. Pass **basename only** to `browser_take_screenshot` — full paths double-prefix and fail EINVAL.

**Order per viewport (complete A→C or D→E before changing width):**

1. `Emulation.setDeviceMetricsOverride` with `mobile: true` for 390 and 768; `mobile: false` for 1280.
2. `browser_navigate` to the route (same tab) — **required after every emulation change** (otherwise screenshots lie about tier).
3. Wait until list primary task is reachable (`browser_cdp` `Runtime.evaluate` or snapshot shows grid/cards loaded).
4. **Tablet/desktop only:** evaluate and **paste into critic prompt**: `JSON.stringify({ innerWidth: window.innerWidth, innerHeight: window.innerHeight })` — abort tablet capture if `innerWidth !== 768`.
5. Capture stills for that viewport only.
6. Only then change emulation for the next width.

**Desktop grid (1280-E):** wait until the list body is populated (snapshot shows row actions like `Lock user`, not only "Loading…") before the desktop still — empty loading frames invalidate critic STOP.

**Nav open (390-B):** click hamburger → `Runtime.evaluate` `setTimeout(500)` → snapshot must include **drawer** nodes (`Search menu`, nav links) → screenshot. If only backdrop dimming, do not ship the shot — retry. **Close drawer:** `Escape` if the close control is intercepted by the drawer panel.

**Desktop sanity (1280-E):** snapshot must show `Collapse sidebar` (not `Open navigation menu`) and table row actions (e.g. `Lock user`, `History`) — not card-only `More actions` per row.

**Screenshot vs DOM:** If capture tooling mis-labels viewport, attach **snapshot evidence** in the critic prompt (tier cues: `Open navigation menu` vs `Collapse sidebar`, card vs table).

**Critic vision:** Screenshot JPEG may be embedded in a larger canvas. Critic must use **filename + innerWidth log**, not outer white mat, to infer viewport.

### Capture matrix (each round — minimum)

Not one screenshot — a **set** per round:

| # | Viewport | State |
|---|----------|--------|
| A | 390 | Default list / landing |
| B | 390 | Hamburger **open** (nav overlay) |
| C | 390 | Worst-case UI: dialog **or** create/edit **or** filter open |
| D | 768 | Same flows as A–C (can combine if identical) |
| E | 1280 | Desktop sanity (no regression) — grid **loaded** (row actions in DOM) |
| F | 1280 | Optional: list scrolled down ~200px — page toolbar collapsed if `useCollapsingListToolbar` wired — scroll the **grid body** host (`[data-table-grid-scroll-owner]` / `AppTableGrid` `onScroll`), not `window`; after CDP `scrollTop`, **dispatch** `scroll` on that node or use `browser_scroll` so React collapse runs |

Nested editor pages: add **390** shot showing **inspector stack** (scroll rail if needed).

After patches, **re-shot the states that changed** at minimum; full matrix on final round.

### Patch

- P0 + P1 only. Minimal diff.
- Shared primitives first: `AppTableGrid`, `ToolbarActionGroup`, `ToolbarActionGroupWithRefresh`, `ListFilterToolbarControl` + `visibility`, `AppDialogShell`, `FileManagerPageView`-style splits, inspector compact stack.
- No admin-shell geometry lock violations.
- Match references: `UsersPageView`, `UserFilterToolbar`, `FileManagerPageView`, `IdeaFoundryViewRail` (per shard).

### Patch playbook — CRUD list page (reference: Users)

| Area | Compact expectation | Shared lever |
|------|---------------------|--------------|
| Shell bleed | White host edge-to-edge; atmosphere not visible beside host | `SHELL_BOUNDED_HORIZONTAL_PAD_CLASS` (`max-lg:px-0`) — **not** zeroing `PAGE_TOOLBAR_CONTAINER` |
| Toolbar filters | Search + high-cardinality selects; no duplicate Filter entry on phone when inline filters suffice | `ToolbarFilterSelect.visibility`, `ListFilterToolbarControl` default `hide-phone` |
| Toolbar actions | Primary + ⋯; Refresh inside ⋯ on compact | `ToolbarActionGroupWithRefresh` |
| Desktop toolbar row | Single `lg:h-14` row; filters **one line** (`lg:flex-nowrap`); actions never overlap filters | `page-toolbar-filters-cluster` / `page-toolbar-actions-cluster` in `index.css` — do not clip filters at 2rem with wrap; roles select narrower `lg`–`xl`; secondary filters `wide-only`; optional `useCollapsingListToolbar` on scroll down |
| Grid | `presentation="auto"`, `cardBelow` tablet; explicit `compact.tablet.cardsPerRow` when cards | `getCardRowActions`, `cardLabeled` primary, `resolveGridCardActionsMaxVisible` |
| Card fields | No placeholder `—` rows | `card.phoneRole` / `tabletRole: 'hidden'`, `hideBelow` |
| Card actions | Phone: labeled primary + ⋯ | `splitGridRowActions` keeps ≥1 inline when overflow exists |
| Compact admin state | Hiding table columns must **not** remove the only lock/roles/edit affordance | Show lock + roles on cards (`card` fields); mirror **Edit profile · Edit roles · Lock** in `getCardRowActions` |
| Dialog create | Near-fullscreen on `isCompactChromeTier` | `CreateEditModalShell` / `AppDialogShell`; **`StepWizardShell`** must mirror `useCompactFullscreen` + `CREATE_EDIT_MODAL_PHONE_*` (User create wizard) |

After patches that touch toolbar or cards, **DOM-spot-check** at 390 and 1280 before critic (search `offsetWidth > 50`; card button named `Login As`).

### Re-check

Same flows in browser after patch, then **new screenshots** → **new critic**. Never tell the operator “should be fixed” without critic **STOP** on the latest images.

---

## Loop checklist (copy every engagement)

```
Responsive pass — <route / pageKey>

Round 0
- [ ] Baseline capture matrix (390/768/1280)
- [ ] Critic → punch list
- [ ] Parent patches P0/P1 (if any)

Round 1
- [ ] Post-patch capture matrix
- [ ] Critic → punch list or STOP

Round 2 (only if CONTINUE)
- [ ] Capture + critic + patch

Round 3 or STOP (max 3 patch rounds after baseline)
```

**Max 3** patch rounds after baseline (same cap as `appendo-qa-ui-visual-pass`). Escalate product questions; do not guess.

### After critic CONTINUE (automatic — no operator reminder)

1. Patch P0 + P1.
2. **Append** [`LESSONS.md`](./LESSONS.md) (same turn).
3. **Upgrade** this `SKILL.md` — new checklist row, capture gate, P1 example, or critic prompt bullet (same turn).
4. Re-run capture protocol (full matrix on final round).

---

## Start here

1. Confirm **one** page (route + `pageKey`). Several pages → queue them; finish loop on #1 first.
2. Load **`ui-responsive`** + one surface shard.
3. Base Components living sample for controls you will touch.
4. Run **Round 0** critic before substantive patches (unless operator scoped a one-line fix and still wants verification shots).

---

## Finish (operator handoff)

Only after critic **STOP** on the **latest** screenshots:

1. What was wrong on compact (one sentence).
2. What changed (bullets).
3. **Critic STOP** on which viewports/states (explicit).
4. Remaining P2 or product questions.
5. Optional: next page in wave.

Do **not** hand off with “please check on your phone.” The skill exists so that check already happened in-session.

---

## Relationship to `appendo-qa-ui-visual-pass`

| Skill | Focus |
|-------|--------|
| **ui-responsive-pass** | 390 / 768 / 1280, tiers, nav, grids, dialogs, splits, inspector |
| **ui-visual-pass** | Desktop aesthetics, hierarchy, rule stacking |

A page can run responsive pass first, then visual pass on desktop if needed. Do not merge into one self-review.
