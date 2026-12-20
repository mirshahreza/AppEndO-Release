# Phase 4 — Studio routes (functional depth)

Copy route list from [appendo-qa-smoke-pass ROUTES.md](../appendo-qa-smoke-pass/ROUTES.md). For each `pageKey` not marked `skip`:

| Tier | Action |
|------|--------|
| **T0** | Direct list URL — screenshot `studio-{pageKey}-t0.png` |
| **T1** | Wait for grid / workspace / empty state — `t1` screenshot |
| **T2** | Open **Create** / **Add** / one section tab — Cancel/Escape — `t2` screenshot |
| **T3** | Nested `edit/new` when documented in [SURFACES.md](../appendo-qa-smoke-pass/SURFACES.md) |
| **F** | **Functional probe** (below) — `studio-{pageKey}-functional.png` |

### Functional probe examples (pick one safe action)

| pageKey | Probe |
|---------|--------|
| `users` | Open filter bar or column menu (no delete) |
| `roles` | Row select checkbox |
| `base-info` | Expand tree node |
| `data-studio` | Select object in tree |
| `component-designer` | Open component list row |
| `settings` | *(Phase 2 already covered — T0 smoke only)* |
| `theme-designer` | *(Phase 1 already covered — T0 smoke only)* |
| `base-components` | *(Phase 3 already covered — T0 smoke only)* |
| `sql-console` | Focus editor, type `SELECT 1` — do not run destructive SQL |
| `cache` | View keys list only — no flush |
| `git` | Select repo branch list |
| `file-manager` | Navigate folder (no delete) |

**Packages:** installed package routes / vertical-product — same as ROUTES.md; skip if not in sidebar unless operator installed package.

Track PASS in [`QUEUE.md`](./QUEUE.md) Phase 4. Do not duplicate full Settings/Base/Appearance depth here — only confirm routes still work after Phases 1–3 fixes.
