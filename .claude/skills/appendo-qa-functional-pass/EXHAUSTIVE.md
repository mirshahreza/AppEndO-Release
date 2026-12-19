# Exhaustive end-user QA (operator request)

**Goal:** Every automatable catalog option value changes the living preview without P0 errors, with screenshots. Plus DOM scan of all config `<select>` controls in dedicated workspaces, deep settings toggles/selects, and full appearance + studio routes.

**Not the same as** standard `@appendo-qa-functional-pass` (one probe per section).

Shared background contract: [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md) · helpers in `workspace/qa-runners/lib.mjs`.

## Run

```bash
# Full pipeline (hours; resume-safe)
node workspace/functional-pass/run-exhaustive-pass.mjs

# Phases
set EXHAUSTIVE_PHASE=matrix|base|settings|appearance|routes|all
```

## Artifacts

| Path | Purpose |
|------|---------|
| `workspace/functional-pass/exhaustive-catalog-matrix.json` | ~2.6k catalog steps from `export-exhaustive-matrix.ts` |
| `workspace/functional-pass/exhaustive-progress.json` | Resume ledger (`done` / `fails`) |
| `workspace/functional-pass/exhaustive-run.log` | Timestamp log |
| `workspace/functional-pass/screenshots/exhaustive/` | `cat-*` and `dom-*` and `settings-*` PNGs |

## Strategy

1. **Catalog steps** — `data-bc-option="{optionId}"` on primitive fields; preconditions from `visibleWhen`.
2. **DOM scan** — every native `select` in the config column per section (covers dedicated workspaces like `grid`).
3. **Settings** — each select option + switch toggle (revert pass) with screenshot.
4. **Appearance / routes** — reuse `run-functional-pass.mjs` phases 1 and 4.

On **FAIL**, fix P0/P1 in app code, delete failing keys from `exhaustive-progress.json` or re-run from section, continue.
