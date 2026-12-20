# Package UI gate (planner checklist)

Before finishing any operational `p-packages-<slug>.md`, verify Phase 3 is **executable**, not
aspirational. Full rules: [`docs/standards/package-ui.md`](../../../docs/standards/package-ui.md).

## Must appear in the plan

1. **Page → pattern map** — each list/editor/vocab/settings page named against a living reference
   (Users list, Idea Foundry inspector rail, package vocab, SettingsFormGroup, …).
2. **ASCII main/rail/action bar** for every deep editor; every field mapped (main section / rail /
   dialog / locked).
3. **Cards vs table** per collection with density justification; vocab uses `cardVariant="catalog"`.
4. **Closed enum vs manageable vocab** table — closed = no page; manageable = shared
   `form.base-info-record` per [`base-info-vocab-ui.md`](./base-info-vocab-ui.md).
5. **Control → Base Components section map** — every interactive control cites a
   `/studio/base-components` section (`toolbar`, `text-fields`, `choice-fields`, `selection-fields`, `grid`, `kanban`, `confirm`,
   `toast`, …). Raw HTML inputs forbidden. Kanban = `UiKanbanBoard` when a board is required.
5b. **Paginated lists include footer sort** — every collection with `GridPagingFooter` /
   `showPagingFooter` also exposes **sort field + sort direction** in that footer
   (`showSortControls`, `sortOptions`), matching Server Functions. Do not put
   sort in the toolbar unless a shard exception says so. Catalogs that intentionally omit
   paging (`pagination: false`) are exempt.
6. **Phase 3 sub-phases** — at least: 3a nav+vocab → 3b one golden list+editor → remaining catalogs.
7. **Scaffold path** — `scripts/<slug>-phase3/` modeled on `scripts/crm-phase3/`; Auto-CRUD forbidden.
8. **Acceptance** — link generalized checklist in `package-ui.md` (incl. Base Components rows 21–24)
   + domain-specific rows; live-verify (HTTP + browser) named.
9. **Agent rules** — rollback sub-phase; no UI start without this gate; no duplicate Base Info forms;
   open Base Components before scaffolding controls.

## Reject

- Phase 3 that only says “build N designer pages according to UX” without the above.
- Sidebar described as “read-only text” without the [`ui-inspector-rail.md`](../../../docs/standards/ui-inspector-rail.md) contract (cards, KV grid, chips, **None selected**).
- All Base Info categories given operator pages when domain code locks shortNames (treat as closed).
- Custom package widgets or raw `<input>`/`<textarea>`/`<select>` when a Base Components section exists.
- Hand-rolled Kanban CSS when `UiKanbanBoard` (BC section `kanban`) / Designer `viz.kanban` exists.
- Chat-bubble product kits for ticket threads when the plan specifies a simple DirectionalText stack.