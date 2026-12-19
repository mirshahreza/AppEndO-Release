# appendo-qa-smoke-pass — run learnings (append-only)

Format: `## YYYY-MM-DD — {pageKey or topic}` + bullets. Promote repeated lessons into `SKILL.md` same session.

---

## 2026-09-25 — list-page scroll regression batch

- **Symptom:** `ReferenceError: ListPageShell is not defined` / `onListBodyScroll is not defined` / `page is not defined` on multiple studio list pages.
- **Cause:** Incomplete list-page shell migration (missing imports, wrong scroll prop names, stray JSX closing tags, hook destructuring omitted).
- **Fix:** Patched `roles`, `my-apis`, `my-messages`, `logs`, `base-info`, `org-geo`, `workbooks` toolbar class import; dev server restart to clear stale Vite transforms.
- **Promoted to SKILL:** no

## 2026-09-25 — Playwright smoke runner

- **Symptom:** Headless sweep false FAIL on `ERR_ABORTED` and optional package slot noise.
- **Cause:** Navigation cancels in-flight `/api` requests; `[PackageSlotRegistry]` logs on pages with package slots.
- **Fix:** `workspace/smoke-pass/run-studio-queue.mjs` filters aborted requests + package slot registry errors; single login context.
- **Promoted to SKILL:** no

## 2026-09-25 — Installed package routes

- **Symptom:** Core studio queue PASS; package rows still `skip`.
- **Cause:** Optional section not exercised by default runner.
- **Fix:** `SMOKE_PACKAGES=1` + `PACKAGE_QUEUE` in `run-studio-queue.mjs`; installed package routes PASS (`queue-results-packages.json`).
- **Promoted to SKILL:** no

## 2026-12-09 — fresh worktree wipes published Designer pages

- **Symptom:** after the sweep, a package editor route said "Page module … is not available"; `git status` showed 1,409 tracked files deleted (package + vertical-product page modules, Designer snapshots, publish index entries).
- **Cause:** `GET /api/component-designer/drafts` (and the package list) call `reconcileDeletedDesignerArtifacts()`, which deletes every snapshot, publish entry and page module whose draft is not in `workspace/designer/drafts/`. Drafts are gitignored, so a new worktree has none.
- **Fix:** restored with `git checkout -- workspace/`. Root-cause fix tracked separately. Until then, copy `workspace/designer/drafts/` from the main checkout into a new worktree before opening Designer pages.
- **Also:** the old `run-studio-queue.mjs` runner is gone; an in-page iframe sweep (resource `responseStatus` + console hooks) works with a pane sign-in. Vite "optimized dependencies changed. reloading" reloads the top page in dev; persist results in `sessionStorage`.
- **Promoted to SKILL:** no
