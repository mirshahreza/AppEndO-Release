---
name: appendo-qa-functional-pass
description: >-
  Full-app functional QA for AppEndO Studio: non-stop sweep with step screenshots,
  behavior verification, P0/P1 fixes, and re-verify before advancing. Covers
  Appearance (complete matrix), every Settings section, every Base Components
  catalog section, then all studio routes with deeper probes than smoke pass.
  Supports hours-long background runners (see BACKGROUND-EXECUTION.md, EXHAUSTIVE.md).
  Use when the operator says تست عملکرد, functional pass, کل اپ رو تست کن,
  settings و base components, @appendo-qa-functional-pass, or wants end-to-end
  capability QA with fixes — not aesthetics-only (appendo-qa-ui-visual-pass) or viewport-only
  (appendo-qa-ui-responsive-pass). Do NOT stop for operator confirmation between queue items
  unless blocked (auth, missing package, destructive action).
---

# App functional pass

Prove **features work as designed**: controls change state, APIs succeed, shell
reacts, dialogs open/close safely. **Run the full queue without pausing** until
[`QUEUE.md`](./QUEUE.md) is complete or a hard blocker is documented.

This extends [`appendo-qa-smoke-pass`](../appendo-qa-smoke-pass/SKILL.md) (load + shallow modal)
with **deeper interaction** and **mandatory Appearance + Settings + Base Components**
phases before the studio route sweep.

| Skill | Scope |
|-------|--------|
| `appendo-qa-smoke-pass` | Every route loads; minimal T0–T3 |
| **This skill** | Above + full Appearance/Settings/Base Components + per-page functional probe |
| `appendo-qa-ui-visual-pass` | One page aesthetics loop |
| `appendo-qa-ui-responsive-pass` | Viewport critic loop |

**Standards:** load one shard from `docs/standards/` only when fixing that surface.
**AGENTS.md** always-on rules apply (base components, FSD, English copy, greenfield).

---

## Background execution (hours-long)

For **exhaustive** option-by-option QA (screenshots + resume), use
[`EXHAUSTIVE.md`](./EXHAUSTIVE.md) and `node workspace/functional-pass/run-exhaustive-pass.mjs`.
Shared contract: [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md) · [`workspace/qa-runners/lib.mjs`](../../../workspace/qa-runners/lib.mjs).

**Default functional pass (shallower):** `node workspace/functional-pass/run-functional-pass.mjs` with
`FUNCTIONAL_PHASE=1|2|3|4|all`. Prefer terminal runner for full queue; use Browser MCP for fixes and spot checks.

---

## Non-stop rule

1. Read [`QUEUE.md`](./QUEUE.md) — start at the first `pending` / `NEXT` row.
2. Execute the phase checklist — screenshot + verify + fix loop per step.
3. Mark row `PASS` or `FAIL→fixed` in the queue file.
4. **Immediately** advance to the next row. Do not ask “continue?” mid-queue.
5. Stop only when: queue finished, or **hard blocker** (login required, package
   not installed, production data risk) — log in [`LESSONS.md`](./LESSONS.md) and
   mark `skip` with reason, then continue the queue.

---

## Artifacts

| Output | Path |
|--------|------|
| Screenshots | `workspace/functional-pass/screenshots/` |
| Progress | [`QUEUE.md`](./QUEUE.md) status columns |
| Session log | [`LESSONS.md`](./LESSONS.md) |
| Appearance regression | `node workspace/smoke-pass/run-appearance-automated-tests.mjs` |

**Screenshot naming:** `{phase}-{slug}-{step}.png` — e.g. `appearance-shell-fluid-preview.png`,
`settings-ai-models-loaded.png`, `base-grid-preview-toggle.png`,
`studio-users-t2-create-open.png`.

**Browser:** basename only to `browser_take_screenshot` (Windows path prefix bug).

---

## Session bootstrap (once)

1. **Dev server** — `http://127.0.0.1:3200`. Start if down.
2. **Auth** — [`docs/standards/dev-auth.md`](../../../docs/standards/dev-auth.md), ADMIN cookie session.
3. **Culture** — default `us` → `/us/studio/…`
4. **Browser MCP** — navigate → lock for sweep → unlock when entire queue done.
5. **Error instrumentation** — install same CDP listeners as [`appendo-qa-smoke-pass`](../appendo-qa-smoke-pass/SKILL.md) §Error collection (`window.__appendoSmokeLog`).
6. **Reset error buffer** at each new queue row (new page/section).

Optional fast gate before Phase 1:

```bash
node workspace/smoke-pass/run-appearance-automated-tests.mjs
```

If it fails, fix tests first, then start browser Phase 1.

---

## Per-step loop (every queue row)

```
Functional — {id}:
- [ ] Navigate / open section
- [ ] Screenshot — settled UI
- [ ] Execute planned probe(s) — see phase shard
- [ ] Screenshot — after interaction
- [ ] Verify expected outcome (DOM, API, visible chrome)
- [ ] Read error buffer — P0/P1 must be empty
- [ ] If fail → minimal fix → re-run this row from navigate
- [ ] Update QUEUE.md → PASS
- [ ] Next row (no user prompt)
```

### Defect ranks (same as smoke pass)

| Rank | Action |
|------|--------|
| **P0** | Fix before leaving row |
| **P1** | Fix this pass if reasonable |
| **P2** | Note in LESSONS.md only |

### Fix discipline

- Minimal diff; match feature patterns; no legacy shims.
- After shared/shell fix: re-run **current row** and re-run automated appearance tests if Phase 1 touched.

---

## Phases (order is fixed)

| Phase | Shard | What “done” means |
|-------|--------|-------------------|
| **1** | [`APPEARANCE.md`](./APPEARANCE.md) | Every shell + atmosphere control probed; portal restored to rail after hidden tests |
| **2** | [`SETTINGS.md`](./SETTINGS.md) | Every settings section URL loads; one safe interaction + screenshot each |
| **3** | [`BASE-COMPONENTS.md`](./BASE-COMPONENTS.md) | Every catalog section URL; living preview visible; one config toggle where available |
| **4** | [`STUDIO-ROUTES.md`](./STUDIO-ROUTES.md) | Every studio route: T0–T3 + functional probe |
| **5** | QUEUE §Packages | Only if package routes exist in nav |
| **6** | Finish gate | Below |

Deep shards hold step lists; **do not skip Phase 1–3** to rush routes.

---

## Finish gate

Before reporting done:

1. [`QUEUE.md`](./QUEUE.md) — no unexplained `pending` (only documented `skip`).
2. Re-run `node workspace/smoke-pass/run-appearance-automated-tests.mjs` — must pass.
3. [`LESSONS.md`](./LESSONS.md) — blockers + P2 notes.
4. Operator summary: counts PASS/skip/fixed, screenshot folder path, top fixes.

---

## Refreshing queues when product changes

| Shard | Regenerate from |
|-------|------------------|
| Settings sections | `src/shared/api/contracts/settings/scopes.ts` |
| Base Components sections | `TARGET_BASE_COMPONENT_SECTION_IDS` in `src/features/base-components/catalog/sections/catalogSections.options.ts` |
| Studio routes | `.claude/skills/appendo-qa-smoke-pass/ROUTES.md` + registry |

After registry edits, sync STUDIO-ROUTES table and BASE-COMPONENTS / SETTINGS lists if IDs changed.

---

## Additional resources

- Master queue: [`QUEUE.md`](./QUEUE.md)
- Appearance matrix: [`APPEARANCE.md`](./APPEARANCE.md)
- Settings sections: [`SETTINGS.md`](./SETTINGS.md)
- Base Components sections: [`BASE-COMPONENTS.md`](./BASE-COMPONENTS.md)
- Studio routes: [`STUDIO-ROUTES.md`](./STUDIO-ROUTES.md)
- Prior Appearance QA notes: [`workspace/smoke-pass/APPEARANCE-QA.md`](../../../workspace/smoke-pass/APPEARANCE-QA.md)
