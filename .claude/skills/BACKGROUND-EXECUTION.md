# Background execution — shared contract (all AppEndO QA skills)

**Audience:** AI agents running `@appendo-qa-smoke-pass`, `@appendo-qa-functional-pass`, exhaustive pass,
`@appendo-qa-ui-visual-pass`, `@appendo-qa-ui-responsive-pass`, `@appendo-qa-vertical-product-i18n-visual-pass`, `@appendo-perf-full*`.

Build/plan skills (no Playwright queue): [`BACKGROUND-BUILD.md`](./BACKGROUND-BUILD.md).

**Goal:** Multi-hour sweeps **without operator prompts**, **without burning chat tokens** on
every step. The **Node/Playwright runner** does the loop; the agent **bootstraps, fixes
after phases, and summarizes**.

---

## Non-stop rules

1. Read the skill’s **QUEUE / ROUTES / ROLLOUT** — first `pending` or `NEXT` row only.
2. Prefer **`node workspace/.../run-*.mjs`** (or skill runner) in a **terminal background job**
   over driving every step via Browser MCP when the queue has **>20** items.
3. **Do not ask** “continue?” between rows. Log blockers in the skill’s **LESSONS.md**,
   mark `skip` with reason, advance.
4. **Resume:** progress files are append-only ledgers — re-run the same command; completed
   keys are skipped.
5. **Fix discipline:** P0/P1 from **product** failures → minimal patch → re-run **failed keys
   only** (delete those entries from progress JSON or use skill-specific `RERUN_FAILS=1`).
   Automation noise (overlay, Reset timeout) → fix **runner** in `workspace/qa-runners/`,
   not the app, unless it is a real UX bug.

---

## Standard artifacts

| Artifact | Purpose |
|----------|---------|
| `workspace/<skill-id>/progress.json` | `{ "done": { "<key>": { "status", "file?", "error?" } }, "fails": [] }` |
| `workspace/<skill-id>/run.log` | ISO timestamp lines; runner appends |
| `workspace/<skill-id>/screenshots/` | PNGs; basename-only if using Browser MCP |
| Skill `QUEUE.md` / `ROUTES.md` / `ROLLOUT.md` | Human + agent status columns |

**Progress key shape:** `{phase}:{scopeId}:{stepId}:{hash}` — stable across resumes.

---

## Runner bootstrap (every Playwright runner)

```text
APPENDO_URL=http://127.0.0.1:3200
APPENDO_SMOKE_PASSWORD=<dev admin>
PLAYWRIGHT_CHANNEL=chrome
<SKILL>_PHASE=all|…   # skill-specific phase split
```

Shared helpers: [`workspace/qa-runners/lib.mjs`](../../workspace/qa-runners/lib.mjs)

Session: `loginViaApi`, `collect(page)`, `assertClean`, `resetHits`, `dismissOverlays`,
`resetBaseSection(page)` (Escape + Reset `force: true`), `saveProgress` / `loadProgress`.

**Wait for Base Components / heavy pages:** `waitForSelector('[data-bc-preview-root]')` +
**≥3s** settle before scanning config.

**UiSelect / HeroUI:** scan `button[aria-haspopup="listbox"]` and `[role="listbox"] [role="option"]`,
not only native `<select>`.

---

## Agent vs runner (token budget)

| Who | Does |
|-----|------|
| **Runner** (hours) | Navigate, interact, screenshot, write progress — **no LLM** |
| **Agent** (minutes) | Start server, launch runner, triage `fails`, patch code, re-run failed slice, update QUEUE |

Operator can monitor without chat: PNG count, `progress.json` mtime, tail `run.log` for `Done.`.

---

## Concurrency (parallel overnight jobs)

**Rule:** at most **one** Playwright-heavy job mutating Studio at a time. Never two instances of the **same** runner (same `progress.json`).

| Safe together | Avoid together |
|---------------|----------------|
| `run-exhaustive-pass` **`base`** (or DOM scan) + `run-optimization-pass` | Two Playwright runners on `127.0.0.1:3200` (smoke + exhaustive + visual…) |
| `run-optimization-pass` + agent **not** editing `src/` | `EXHAUSTIVE_PHASE=settings` or `appearance` + any other Studio browser QA |
| Capture-only queues **after** exhaustive leaves settings/appearance | Same runner started twice (corrupts progress JSON) |
| Build skills (`BACKGROUND-BUILD.md`) when no browser QA runs | Agent patching code while any Playwright job runs |

**Overnight orchestrator** (wait for an in-flight exhaustive, then chain phases + smoke):

```bash
node workspace/overnight/run-overnight.mjs
```

See [`workspace/overnight/README.md`](../../workspace/overnight/README.md). Dev server must stay up (`APPENDO_URL`, default `http://127.0.0.1:3200`).

**Phase order when stacking manually:** exhaustive `base` → `settings` → `appearance` → `routes` → smoke queue → capture phase (see `workspace/overnight/capture-phase.mjs`) — one Playwright job at a time.

---

## Skill → runner map

| Skill | Background runner |
|-------|-------------------|
| `appendo-qa-smoke-pass` | `node workspace/smoke-pass/run-studio-queue.mjs` |
| `appendo-qa-functional-pass` | `node workspace/functional-pass/run-functional-pass.mjs` |
| Exhaustive (functional) | `node workspace/functional-pass/run-exhaustive-pass.mjs` |
| `appendo-qa-ui-visual-pass` | `node workspace/ui-visual-pass/run-visual-capture.mjs` (single route) · full studio: `run-visual-studio-queue.mjs` |
| `appendo-qa-ui-responsive-pass` | `node workspace/ui-responsive-pass/run-responsive-capture.mjs` · full studio: `run-responsive-studio-queue.mjs` |
| `appendo-qa-vertical-product-i18n-visual-pass` | `node workspace/vertical-product-i18n-pass/run-vertical-i18n-capture.mjs` |
| `appendo-perf-full` / axis skills | `node workspace/optimization-pass/run-optimization-pass.mjs` (`OPTIMIZATION_AXES=…`) |
| `appendo-perf-startup` | Agent-driven — `npx tsx scripts/measure-boot.ts` (no Playwright queue) |

Critic / patch loops (`appendo-qa-ui-visual-pass`, `appendo-qa-ui-responsive-pass`) stay **agent-driven** after
capture batches; runners only automate **capture + progress**.

---

## Finish gate (every skill)

1. Queue / ROUTES / ROLLOUT — no unexplained `pending` (only documented `skip`).
2. `progress.json` — `fails` triaged (fixed, skipped, or logged P2 in LESSONS).
3. Operator summary: PASS / skip / fixed counts, screenshot folder, top fixes.
