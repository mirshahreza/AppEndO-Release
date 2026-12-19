---
name: appendo-qa-smoke-pass
description: >-
  Full-app smoke QA for AppEndO Studio: visit each route (direct URL and
  shallow modal/nested-editor surfaces), capture screenshots, collect console
  and network failures, fix P0 runtime errors, re-verify, then advance the
  queue. Use when the operator says دور بزن کل اپ, smoke pass, صفحه به صفحه
  ارور نداشته باشه, regression sweep, every page should load, پنجره/مودال
  باز بشه, @appendo-qa-smoke-pass, or after a broad refactor and they cannot manually
  click every screen. Do NOT use for appendo-qa-ui-visual-pass (aesthetics) or
  ui-responsive-pass (viewport tiers) unless the operator also names those.
  Do NOT use for optimization / dead-code / security-only passes.
---

# App smoke pass

Catch **runtime regressions** before the operator does: white screen, React error
overlay, error boundary, toast errors, red console noise, and failed `/api`
calls on load. **One page at a time** — fix and re-verify the same surface
before advancing.

This is **functional smoke**, not pixel critique. No critic subagent unless the
failure is ambiguous from logs + screenshot.

**Related skills (narrower scope):**

| Skill | When |
|-------|------|
| `appendo-qa-ui-visual-pass` | One page, design/hierarchy defects |
| `appendo-qa-ui-responsive-pass` | Viewport tiers + layout critic loop |
| `appendo-qa-vertical-product-i18n-visual-pass` | Package culture strings |

**Standards (load only if the fix touches that surface):** `dev-auth`, `deep-linking`,
`ui-dialog`, `crud-pages`, feature shard — not the whole `docs/standards/` folder.

---

## Background execution (hours-long)

Run the full route queue **without chat token burn**:

```bash
node workspace/smoke-pass/run-studio-queue.mjs
# package routes: set SMOKE_PACKAGES=1
```

**Resume:** `workspace/smoke-pass/progress.json` — completed `pageKey` rows skipped on re-run.  
**Log:** `workspace/smoke-pass/run.log`  
Contract: [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md)

Agent: start runner in background → triage `fails` / update [`ROUTES.md`](./ROUTES.md) when phase completes.

---

## Rollout strategy

| Mode | When |
|------|------|
| **Queue sweep** (default) | Operator wants whole app or “after this refactor” — walk [`ROUTES.md`](./ROUTES.md) in order |
| **Single page** | Operator names `pageKey` or route — run probes for that entry only, still full tier ladder |
| **Audit only** | Log PASS/FAIL + screenshots, no patches — only if operator says “report only” |

**Rule:** maintain [`ROUTES.md`](./ROUTES.md) status as you go. Do not ask which page is next.

**Artifacts:** `workspace/smoke-pass/{pageKey}-smoke-{tier}.png` — **basename only** to
`browser_take_screenshot` (full paths double-prefix and fail on Windows).

---

## Session bootstrap (once per engagement)

1. **Dev server** — default `http://127.0.0.1:3200` (match repo dev port). If down, start it; do not smoke against a stale build.
2. **Auth** — [`docs/standards/dev-auth.md`](../../../docs/standards/dev-auth.md). Sign in as **ADMIN** (or role that can open every queued route). Cookie session only.
3. **Culture** — default `us` → base `http://127.0.0.1:3200/us/studio/…`
4. **Browser MCP** — `browser_navigate` → `browser_lock` for the sweep → `browser_lock` unlock when done.
5. **Instrumentation** — before the first page, install listeners via `browser_cdp` (see §Error collection). Reset the buffer when starting a **new page** (new tier reuses same page buffer until PASS).

**Registry-only routes** (not in sidebar) still get a direct URL — see `ROUTES.md` and
[`docs/ai/CODEBASE_INDEX.md`](../../../docs/ai/CODEBASE_INDEX.md) §Registry-only.

---

## Per-page loop (mandatory shape)

Copy and update this checklist each page:

```
Smoke — {pageKey}:
- [ ] T0 list URL loaded
- [ ] T1 primary workspace settled (not stuck loading)
- [ ] T2 modal/drawer probe (if applicable)
- [ ] T3 nested-editor URL (if applicable)
- [ ] Errors empty → PASS in ROUTES.md
- [ ] Or: fix → re-run failed tiers → PASS
```

### T0 — List route

- Build URL: `/{culture}/studio/{routePattern}` (dashboard: `/{culture}/studio` or `/{culture}/studio/`).
- `browser_navigate`, wait for shell (snapshot shows page toolbar or workspace chrome).
- Screenshot: `{pageKey}-smoke-t0-list.png`
- Run §Error collection. Any **P0** → stop tiers, fix, restart from T0.

### T1 — Settled workspace

Interact only enough to prove the main region mounted:

- Lists: wait until grid **or** intentional empty state **or** access-denied message — not endless skeleton.
- Workspaces: one safe click (e.g. first tree node, first tab) if the default view is blank until interaction.

Screenshot: `{pageKey}-smoke-t1-workspace.png`. Collect errors again.

### T2 — Overlay / “window” probe

Goal: catch bugs that only appear when a dialog, drawer, or slide-over opens.

| Surface | Safe probe |
|---------|------------|
| CRUD list with **Create** | Open create dialog/wizard → snapshot → screenshot `t2-create-open` → **Cancel** or `Escape` (no submit) |
| Profile / shell drawer | Open user menu → open **My APIs** or **My Feedback** if queued |
| Settings | Switch **one** section tab (AI Models, Cultures, …) per smoke — not every subsection in one run unless operator extended scope |
| File Manager / Git | Select a benign row or folder if data exists; if empty, T1 empty state is enough |

Skip T2 when `ROUTES.md` marks `tiers: t0-t1-only` or probe would mutate production data.

Screenshot: `{pageKey}-smoke-t2-{probe}.png`. Collect errors.

### T3 — Nested editor URL

For pages with list→edit deep links ([`deep-linking.md`](../../../docs/standards/deep-linking.md)):

- Prefer **`…/edit/new`** or a documented smoke slug in [`SURFACES.md`](./SURFACES.md).
- Never guess destructive item ids; use `new` or skip with note.

Navigate directly (address bar shape is part of the test). Screenshot `t3-edit`. Collect errors.
`WorkspaceBackIcon` or navigate back to list before the next `pageKey`.

---

## Error collection

Use **cursor-ide-browser** + CDP. Parent agent reads the returned JSON; do not rely on memory.

### Install (once per tab, re-run after full navigation if listeners were lost)

`browser_cdp` → `Runtime.evaluate` with `returnByValue: true`:

```javascript
(() => {
  if (window.__appendoSmokeInstalled) return { ok: true, already: true };
  window.__appendoSmokeLog = { console: [], pageErrors: [], rejections: [] };
  const push = (level, args) => {
    const text = args.map((a) => {
      try { return typeof a === 'string' ? a : JSON.stringify(a); }
      catch { return String(a); }
    }).join(' ');
    window.__appendoSmokeLog.console.push({ level, text, t: Date.now() });
  };
  ['error', 'warn'].forEach((level) => {
    const orig = console[level].bind(console);
    console[level] = (...args) => { push(level, args); orig(...args); };
  });
  window.addEventListener('error', (e) => {
    window.__appendoSmokeLog.pageErrors.push({
      message: e.message,
      source: e.filename,
      line: e.lineno,
    });
  });
  window.addEventListener('unhandledrejection', (e) => {
    window.__appendoSmokeLog.rejections.push({
      reason: String(e.reason?.message || e.reason),
    });
  });
  window.__appendoSmokeInstalled = true;
  return { ok: true };
})();
```

Enable network logging when debugging API failures:

- `Network.enable`
- After settle, `Network.getResponseBody` is optional; prefer listing failed requests via evaluate on `performance.getEntriesByType('resource')` filtered to `/api/` with `transferSize === 0` or status from fetch failures logged in console.

### Snapshot heuristics (treat as P0 if seen after load settles)

- Text like `Unexpected Application Error`, `Something went wrong`, `Minified React error`
- Vite/React error overlay root in snapshot
- Full-viewport blank where toolbar exists but body is empty with no empty-state copy

### Read buffer (after each tier)

```javascript
(() => {
  const log = window.__appendoSmokeLog || { console: [], pageErrors: [], rejections: [] };
  const ignore = [
    /Download the React DevTools/,
    /\[culture\] Missing translation key.*dev-reference/,
    /favicon\.ico/,
  ];
  const filter = (text) => !ignore.some((re) => re.test(text));
  const consoleHits = log.console.filter((e) => filter(e.text));
  const pageErrors = log.pageErrors || [];
  const rejections = log.rejections || [];
  return { consoleHits, pageErrors, rejections };
})();
```

### Rank defects

| Rank | Meaning | Examples |
|------|---------|----------|
| **P0** | Ship blocker | Uncaught exception, error boundary, overlay, 5xx on required list API, create dialog crashes on open |
| **P1** | Fix this pass if quick | 404 on optional asset, `[culture] Missing translation key` on studio page, noisy warn that indicates real bug |
| **P2** | Log only | Benign warns, empty grid with no data in dev, skip-tier notes |

**PASS tier** = zero P0 and zero P1 after filters. P2 → note in `ROUTES.md` Notes column.

---

## Fix discipline

1. **Minimal diff** — greenfield; no legacy shims. Match surrounding feature patterns.
2. **Re-run failed tiers only** after fix, then full tier ladder if the fix touched shared `shared/` or shell.
3. **FSD** — `features/` must not import other `features/`.
4. **English-only** production copy in `src/`.
5. After **platform-wide** fix (routing, auth, grid host), re-smoke **current page** then consider re-opening the **previous** PASS page if shared code changed.

Append non-obvious findings to [`LESSONS.md`](./LESSONS.md). Promote repeated lessons into this file same session.

---

## Finish gate

Before telling the operator the sweep is done:

1. `ROUTES.md` updated for every visited row (PASS / FAIL+fixed / skip).
2. Latest screenshots exist for the last FAIL→PASS page.
3. `LESSONS.md` has at least one line if anything surprising happened.

**Operator summary (short):**

1. Pages exercised (count + any skips).
2. P0 bugs found and fixed (pageKey + one line each).
3. Remaining P2 or blocked probes (needs data / destructive / package not installed).
4. Suggested follow-up: `@appendo-qa-ui-responsive-pass` or `@appendo-qa-ui-visual-pass` only if they asked for layout/polish.

---

## Additional resources

- Route queue + status: [`ROUTES.md`](./ROUTES.md)
- Nested `edit/new` slugs and modal probes: [`SURFACES.md`](./SURFACES.md)
