# Mode: responsive

Phone / tablet / desktop adaptation of **one** surface: capture at three widths → external critic → patch P0/P1 → recapture until STOP. Formerly the responsive pass. Canonical rules: [`ui-responsive.md`](../../../../docs/standards/ui-responsive.md) + one surface shard. Critique always comes from the critic step in [`SKILL.md`](../SKILL.md) — never from reading JSX or from memory.

The operator must not be the first person to open a phone view and find breakage. Every change batch ends with fresh screenshots and a critic verdict.

---

## Rollout strategy

**Platform primitives first, then one page per critic loop.**

1. **Platform sub-loop** — fix shared hosts so one fix lifts every consumer: `ToolbarActionGroup` / `ToolbarActionGroupWithRefresh`, `ToolbarSearchInput` / `ToolbarFilterSelect` tokens, `page-toolbar-filters-cluster` and the `index.css` `h-14` pairing, `ListFilterToolbarControl` visibility, `AppGridRowActions` card density, `AppTableGrid` `compact.tablet.cardsPerRow`, `useCollapsingListToolbar`, the studio-tools `lg+` policy.
2. **Wave pages** — then fix only page-specific residue, each page with the full capture → critic → patch loop.

| Approach | When |
|---|---|
| Platform + one page (default) | Primitives, then one anchor page to STOP, then the next |
| Wave of 3–5 related pages | Same loop per page in sequence; never skip the critic between pages |
| Full Studio sweep | Audit only — critic many pages without patching; implementation stays one page at a time |

Wave order: CRUD lists (Users, Packages) → master–detail (File Manager, Git) → nested editors with inspector (Idea Foundry) → heavy workspaces (Data Studio, designers). Status per route lives in [`../responsive-rollout.md`](../responsive-rollout.md) until the #116 coverage ledger (step 6a) replaces it.

---

## Design-system lens (Material 3 + Fluent 2; AppEndO wins on conflict)

### Width bands (no new breakpoints)

| Lens | Compact | Medium | Expanded+ |
|---|---|---|---|
| Material 3 | < 600dp | 600–839 | ≥ 840 |
| Fluent 2 | < 640 | 640–1023 | ≥ 1024 |
| **AppEndO capture** | **390** (`phone` ≤ 399) | **768** (`tablet` 400–1023) | **1280** (`desktop`+) |

Shell policy follows AppEndO 1024 (`lg`).

### Checklist for the critic

- **Navigation:** below `lg` only a modal overlay drawer with scrim — no docked rail, no hover flyouts. Do not demand a bottom navigation bar (Studio IA is deep).
- **Reflow:** primary task reachable without page-level horizontal scroll (WCAG reflow); tables, maps and canvases may scroll inside their own region.
- **Lists on compact:** cards or a single column, not a shrunk desktop table.
- **Long tasks on compact:** near-fullscreen dialog or wizard.
- **Name the technique** for each fix: reposition, reflow, show/hide, re-architect, resize (Fluent).
- **Touch:** adjacent icon controls ≥ 8px apart on compact; sole-path actions ≥ 24px; card-footer actions ≥ 32px (`ui-grid`).
- **Minimum width:** survives 360px; breakage only at 320 is P2.
- **AppEndO overrides:** `viewportTokens` / `isCompactChromeTier` / `isOverlayNavTier` (no ad-hoc `md:` nav forks); admin shell geometry lock; studio tools only `lg+` in `ShellHeaderPageActions`; Base Components; translation keys.

### Typical ranks

| Signal | Rank |
|---|---|
| Page-level horizontal scroll, clipped primary action, docked rail < 1024, desktop table on phone without cards, dialog not near-fullscreen on compact | P0 |
| Toolbar filters or actions overlapping, or filter chrome painting over the grid header at `lg+` | P0 |
| Toolbar icon wall without overflow, inspector side-by-side < `lg`, master–detail not stacked, card ⋯ < 24px on the only path to edit/delete | P1 |
| 1280 shot taken while the grid shows only "Loading…" | P1 (invalid STOP — recapture) |
| Tablet toolbar stacked into many rows where reflow could share one | P2 (name the technique) |

---

## List toolbar, filter bar and scroll chrome

Shard prose: [`ui-toolbar.md`](../../../../docs/standards/ui-toolbar.md) (§Action order, labels and overflow) · [`ui-responsive.md`](../../../../docs/standards/ui-responsive.md) · `src/index.css` (`.page-toolbar`).

### Why toolbars "fall on each other"

On `lg+`, `index.css` locks `.page-toolbar` to `h-14`. A second filter row, or wrapped filters inside a child capped at `max-height: 2rem`, clips and paints over the grid. Fixes are platform fixes, not per-page margins.

| Anti-pattern | Correct lever |
|---|---|
| `flex-wrap` on `PAGE_TOOLBAR_SINGLE_ROW_CLASS` at `lg+` | Never — one logical row; filter tiers + `wide-only` + scroll inside the filters cluster |
| Second desktop filter row | `PAGE_TOOLBAR_MULTI_ROW_CLASS` + `page-toolbar-multi-row` only when the product truly needs 2+ rows |
| Generic `max-height: 2rem` on the filters | `page-toolbar-filters-cluster` (nowrap, hidden-scrollbar overflow) vs `page-toolbar-actions-cluster` (never wraps; `ToolbarActionGroup` moves actions into ⋯ by `priority`) |
| Fixed-width Roles select beside the docked sidebar | `TOOLBAR_FILTER_SELECT_MULTIPLE_HOST_CLASS`: narrower `lg`–`xl`, full width `2xl+` |
| `w-full` on the filters cluster at `lg+` | `lg:w-auto lg:flex-1 lg:basis-0` + the `index.css` grid `minmax(0,1fr) auto` |
| Raising the actions `z-index` over filters | Never — fix the column width and scroll inside the cluster |
| `listPageToolbarCollapsedClass` on the toolbar `className` | `ListPageToolbarScrollRoot` / `Host` + `collapsed`; `useListPageToolbarScroll` + grid `onScroll` |

### Filter bar tiers (every CRUD list)

| Tier | What | Where | Visibility |
|---|---|---|---|
| 1 — primary inline | `ToolbarSearchInput` + 1–2 high-cardinality `ToolbarFilterSelect` | start of the filters cluster | host tokens in `surfaceClasses.ts` |
| 2 — secondary inline | low-priority enumerations (e.g. Person type) | after tier 1 | `visibility="wide-only"` (≥ 1280) |
| 3 — structured predicates | nested AND/OR | `ListFilterToolbarControl`, last in the filters cluster | `hide-phone`; summary in `ListFilterSummaryBand` |
| 4 — column granularity | per-column sort / filter | grid headers only | never duplicated in the toolbar |

Compact: filters stack above actions (`flex-col`); actions are the `always` ones + ⋯ with Refresh folded in (`ToolbarActionGroupWithRefresh`). Desktop: one `lg:h-14` row; actions labeled from `lg`, never wrapping; a visible horizontal scrollbar in the toolbar band never ships.

### List card chrome (reference: Server Functions, Users)

Prose: [`ui-grid.md`](../../../../docs/standards/ui-grid.md) §List card chrome.

- Outer shell on phone and tablet: `APP_TABLE_GRID_CARD_CLASS` (raised tile) — never a borderless flat list below `lg`.
- Gutter: `LIST_PAGE_CARD_GRID_GUTTER_CLASS`; virtualized lists (≥ 25 rows) use `LIST_PAGE_CARD_GRID_INSET_CLASS` + `useVirtualizer({ gap: LIST_PAGE_CARD_GRID_GAP_PX })`.
- Phone: one card per row; same outer tile as tablet.

### Scroll-linked page toolbar

Hide on scroll down into the grid, show on any scroll up or near the top (≤ 24px). The admin shell never changes. Use `useCollapsingListToolbar` on the grid body `onScroll` and `listPageToolbarCollapsedClass(collapsed)` on the toolbar host (reference: `UsersPageView` / `useUsersPage` / `UserFilterToolbar`).

---

## Capture protocol (hard gates)

Viewports: phone **390 × 844**, tablet **768 × 1024**, desktop **1280 × 800**, zoom 100%. Repeat phone in `ir` when the surface is direction-sensitive.

Per viewport, finish all its states before changing width:

1. Set the viewport (mobile emulation for 390 and 768).
2. **Navigate to the route again** after every viewport change — otherwise the page keeps the old tier and the screenshot lies.
3. Wait until the primary task is reachable (grid rows or cards loaded, not "Loading…").
4. For tablet and desktop, read `window.innerWidth` / `innerHeight` and paste it into the critic prompt; abort a tablet capture if the width is not 768.
5. Capture the states for that width.

Matrix per round (minimum):

| # | Width | State |
|---|---|---|
| A | 390 | default list / landing |
| B | 390 | navigation drawer open (the drawer nodes must be present — dimming alone is not a valid shot) |
| C | 390 | worst case: dialog, create/edit or filter open |
| D | 768 | same flows as A–C |
| E | 1280 | desktop sanity with data loaded (table row actions present, sidebar docked) |
| F | 1280 | optional: grid scrolled ~200px, toolbar collapsed — scroll the grid body host and dispatch `scroll`, not `window` |

Nested editors add a 390 shot of the stacked inspector. After patches re-shoot the states that changed; the final round shoots the full matrix. If a screenshot tool mislabels the viewport, put DOM evidence in the critic prompt (`Open navigation menu` vs `Collapse sidebar`, cards vs table).

## Loop

```
Responsive — <route / pageKey>
Round 0: baseline matrix → critic → patch P0/P1
Round 1: matrix → critic → STOP or patch
Round 2–3: only while CONTINUE (max 3 patch rounds after baseline)
Guards green
```

Round 0 always captures the current code before any patch, so the critic and the operator share the "before".

Critic checklist to add to the prompt: overlay nav < 1024; toolbar stack on compact; desktop toolbar one `h-14` row with no overlap; filter tiers; cards on phone and tablet; near-fullscreen dialogs on compact; master–detail and inspector stacked below `lg`; no page horizontal scroll; primary task reachable; the design-system lens above.

## Patch playbook — CRUD list (reference: Users)

| Area | Compact expectation | Shared lever |
|---|---|---|
| Shell bleed | white host edge to edge | `SHELL_BOUNDED_HORIZONTAL_PAD_CLASS` (`max-lg:px-0`) |
| Toolbar filters | search + high-cardinality selects | `ToolbarFilterSelect.visibility`, `ListFilterToolbarControl` `hide-phone` |
| Toolbar actions | `always` action(s) + ⋯, Refresh inside ⋯ | `ToolbarActionGroupWithRefresh` + `priority` |
| Desktop toolbar | one `lg:h-14` row, no overlap | filters / actions cluster tokens in `index.css` |
| Grid | `presentation="auto"`, cards below `lg` | `getCardRowActions`, `cardLabeled` primary |
| Card fields | no placeholder `—` rows | `card.phoneRole` / `tabletRole: 'hidden'`, `hideBelow` |
| Card actions | labeled primary + ⋯ | `splitGridRowActions` |
| Compact admin state | hiding columns never removes the only edit / lock affordance | card fields + `getCardRowActions` |
| Create dialog | near-fullscreen on compact | `CreateEditModalShell` / `AppDialogShell`; `StepWizardShell` mirrors `useCompactFullscreen` |

Before the critic, spot-check the DOM at 390 and 1280 after toolbar or card changes.

## After a CONTINUE round

1. Patch P0 + P1.
2. Append [`../LESSONS.md`](../LESSONS.md) in the same turn.
3. If the lesson changes procedure, a checklist, the critic prompt or ranks, edit this file in the same turn. The same mistake twice becomes a hard gate here.
4. Recapture.

## Finish

Only after the critic says STOP on the latest screenshots, as in [`SKILL.md`](../SKILL.md) §Finish, naming the viewports and states the STOP covered.
