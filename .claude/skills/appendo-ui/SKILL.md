---
name: appendo-ui
description: >-
  The one AppEndO UI skill: build, review, responsive and polish modes for any
  Studio, portal or package surface, all checked against the same touchstone
  (UI style guards + the rubric in ui-design-system §11). Use when building or
  changing a page, dialog, toolbar or grid; for a visual or screenshot pass
  (ظاهر, ویژوال, قشنگش کن, این صفحه رو بهتر کن, visual pass, UI pass); for
  phone/tablet checks (موبایل فرندلی, تبلت, responsive pass, viewport, toolbar
  overlap); for soft polish (خوشگل, گوگولی, playful polish, friendly chrome);
  or @appendo-ui. Do NOT use for dead-code, performance or security passes, or
  for full-app smoke/functional sweeps (appendo-qa-smoke-pass,
  appendo-qa-functional-pass).
---

# AppEndO UI

One skill, four modes, one touchstone. Rules live in the standards shards — this skill says **how to work**, never restates them.

| Mode | Use when | File |
|------|----------|------|
| **build** | Making or changing a surface (page, dialog, toolbar, grid, wizard) | [`modes/build.md`](modes/build.md) |
| **review** | Desktop defect loop on one surface: screenshots → external critic → fix P0/P1 | [`modes/review.md`](modes/review.md) |
| **responsive** | Phone / tablet / desktop tiers on one surface, same critic loop | [`modes/responsive.md`](modes/responsive.md) |
| **polish** | Deliberately soften a working surface (air, hierarchy, Color-it, one hero moment) inside the locks | [`modes/polish.md`](modes/polish.md) |

Pick the mode from the request. "Build it and check it" is **build**, which already ends with the touchstone. A request that names several surfaces runs one surface at a time.

---

## The touchstone (every mode)

A surface is done only when **both** hold:

1. **Guards green** — `npx vitest run scripts/ci/__tests__/uiStyleGuards.test.ts` (also inside `npm run ci:local`). New drift fails with the rule beside it; fix it, never raise the baseline. After removing drift run `npm run guards:ui-style:update`. Patterns and replacements: [`ui-design-system.md` §10](../../../docs/standards/ui-design-system.md). In a package repo the guard is `npm run package:ui-check -- <repo>` (no baseline; `package:pack` refuses on any P0 hit).
2. **Rubric clear** — no P0 or P1 against [`ui-design-system.md` §11](../../../docs/standards/ui-design-system.md) (R1–R14 and the rank table). Build and polish answer it yourself and then verify in the browser; review and responsive get the answers from the critic.

Report the result in those words: "guards green, rubric R1–R14 clear" or which items remain.

## Read before touching a surface

Load **one** shard for the surface, not the whole `docs/standards/` folder:

| Surface | Shard |
|---------|-------|
| Tokens, color, type, radius, widget choice, rubric | [`ui-design-system.md`](../../../docs/standards/ui-design-system.md) |
| Forms, Color it, shell, copy, toasts | [`ui-core.md`](../../../docs/standards/ui-core.md) |
| Toolbars and actions | [`ui-toolbar.md`](../../../docs/standards/ui-toolbar.md) |
| Grids | [`ui-grid.md`](../../../docs/standards/ui-grid.md) |
| Dialogs and wizards | [`ui-dialog.md`](../../../docs/standards/ui-dialog.md) |
| Phone / tablet | [`ui-responsive.md`](../../../docs/standards/ui-responsive.md) |
| CRUD lists and editors | [`crud-pages.md`](../../../docs/standards/crud-pages.md) · [`crud-set.md`](../../../docs/standards/crud-set.md) |
| Inspector rail | [`ui-inspector-rail.md`](../../../docs/standards/ui-inspector-rail.md) |
| Translation keys | [`ui-i18n.md`](../../../docs/standards/ui-i18n.md) |

Then open the living sample and its **Usage** card on `/studio/base-components` for every control you touch (component, props, size, intent; when to use and when not).

## Locks (never break, any mode)

- Base Components only; no raw inputs, no parallel widgets (AGENTS rule 2).
- No new brand, font, palette or page washes. Portal skins come only from the Theme Designer (decision: shared structure, free skin — `ui-design-system.md` §0).
- Translation keys only, English-only source (AGENTS rules 4, 17).
- Admin shell geometry is locked unless the operator asked for a shell fix and confirmed it (AGENTS rule 10).
- FSD downward only; pages stay thin (AGENTS rule 5).
- No fake data rows in charts or tables to make a screenshot look full.

## Critic step (review and responsive; optional in build and polish)

The model that built a surface defends it. Pixel and layout judgment therefore comes from **a fresh subagent that did not build the UI**, on a different or stronger model than the parent where the tool allows it, with the **screenshots attached**. Map this to your IDE:

- Claude Code: the Agent tool, a new agent each round (never resume the previous critic — it saw the old UI), screenshot file paths in the prompt for it to read.
- Other IDEs: their subagent / task tool with image attachments.

Rules for every critic round:

- The critic **does not edit code**; it returns the punch list only. The parent patches.
- Never use the parent model's own judgment as the critic, and never a fast same-family model when a stronger one is available.
- Each round sends **new** screenshots to a **new** critic.
- At most **3** patch rounds per surface. Product questions are written down for the operator, not guessed.

Critic prompt shape (add the mode's checklist from its file):

```
You did not build this UI. Review the attached screenshots as a senior product
designer/engineer on a dense admin tool. Canonical rules:
docs/standards/ui-design-system.md §11 (rubric R1–R14 and ranks) plus <surface shard>.
Locks: Base Components only, existing tokens, translation keys, no new
brand/type/palette, no fake data, semantic color on small surfaces only.
Write only defects, ranked P0 / P1 / P2, each tagged with its rubric item (R#).
No praise, no IA/route/API rewrites, no "make it distinctive".
Return exactly:
P0
- …
P1
- …
P2 (ignore this round)
- …
Verdict: STOP | CONTINUE
```

## Capture

Use the browser for real interaction first (click, type, submit, open the dialog) — a still is not verification, but the critic only sees stills, so capture the states that matter: happy path, empty / loading / error when reachable, and the mode's viewports. Name files `{pageKey}-r{round}-{width}-{state}.png` and never reuse a name across rounds.

Long queues run without a critic and resume safely:

- `node workspace/ui-visual-pass/run-visual-capture.mjs` (one route) · `run-visual-studio-queue.mjs` (all Studio)
- `node workspace/ui-responsive-pass/run-responsive-capture.mjs` · `run-responsive-studio-queue.mjs`

See [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md). The critic and patch loop stays agent-driven after a capture batch.

## Lessons

[`LESSONS.md`](LESSONS.md) is the shared diary for all modes (it began as the responsive pass diary). After a round that ended CONTINUE, a tooling surprise, or operator feedback: append a dated entry. If the lesson changes how the next surface should be done, promote it into the mode file in the same session — the mode file is the contract, LESSONS is the diary.

## Finish (tell the operator)

1. What was wrong or what was built (one sentence).
2. What changed (a few bullets).
3. Touchstone result: guards, rubric items still open, and — in review/responsive — the critic verdict on the latest screenshots and which viewports/states it covered.
4. What you stopped on (P2, product questions).
5. Coverage: for each surface that passed, set its row in `scripts/ci/ui-coverage-ledger.json` to `passed` with the evidence (screenshot paths, critic `STOP`, rubric version, date), then report the line from `npm run ui:ledger -- --check` ("N of M surfaces passed"). Rules: [`ui-design-system.md` §12](../../../docs/standards/ui-design-system.md).

Never hand off with "please check it on your phone" — that check belongs to this skill.
