---
name: appendo-qa-ui-visual-pass
description: >-
  Visual QA loop for one AppEndO page: this agent captures in the browser,
  a different-model subagent critiques the screenshots, then this agent
  patches P0/P1 and repeats. Use when the user names a page/route and says
  ظاهر, ویژوال, قشنگش کن, این صفحه رو بهتر کن, visual pass, UI pass,
  screenshot loop, مدل داخلی, or asks to self-optimize the interface the
  way an external design model would. Do NOT use for اوپتیمایزیشن /
  dead-code / performance / security. Do NOT use appendo-build-frontend-design or
  appendo-build-ui-playful-polish (playful polish is build; this skill is defect QA).
  Never self-critique pixels with the parent model.
---

# UI visual pass

Close the Gemini-in-the-middle loop **inside this session**. Capture is
yours. **Critique is a different model.** Patch is yours again.

Do **not** self-critique the pixels. The same model that built the page
will defend it. Every round must launch a critic subagent.

This is **shipping-admin chrome**, not a new visual identity.
Do **not** load the `appendo-build-frontend-design` skill. Tokens and controls already exist.

**Hierarchy lens (Fluent 2 — layout):** [proximity and spacing](https://fluent2.microsoft.design/layout) — related controls sit closer; section breaks use **whitespace** before extra rules. On critic rounds, flag **dense rule stacking** (already P1) and **flat hierarchy** (primary action not visually dominant vs secondary chrome). Touch targets on desktop visual pass are secondary unless layout is narrow; defer compact target audits to `appendo-qa-ui-responsive-pass`.

## Critic subagent (required)

The operator spends most of their time on interface. Critique is the expensive
step — **never cheapen it.**

Each round, after capture:

1. Save screenshots (browser screenshot tool). Keep the image file paths.
2. Launch `Task` with:
   - `subagent_type`: `generalPurpose`
   - `model`: `claude-opus-5-thinking-high` — always this first. Strongest
     critic in the roster. Not `inherit`. Not the parent model.
   - `file_attachments`: the screenshot paths from this round
   - `run_in_background`: `false`
3. The critic **must not edit code**. It only returns the punch list.
4. You implement P0/P1. Then recapture and send **new** screenshots to a
   **fresh** critic (do not resume the previous critic — it already saw the old UI).

Fallback only if that slug is rejected by the tool: `gpt-5.6-sol-medium`.
**Never** use `inherit`, the parent model, `composer-2.5`, `composer-2.5-fast`,
`cursor-grok-4.6-high-fast`, or `glm-5.2-high` for critique. Fast/same-family
models are the thing this loop exists to avoid.

### Critic prompt (verbatim shape)

Tell the subagent:

- You did not build this UI. Review the attached screenshots as a senior
  product designer on a dense admin tool.
- AppEndO locks: Base Components only, existing color/type tokens, English
  copy, no new brand/type/palette, no fake chart rows, semantic color on
  small surfaces only.
- Flag **stacked parallel horizontal rules** (P1): per-row dividers inside
  bordered cards, plus section borders, plus panel outlines (Fluent: prefer
  spacing ramp / single boundary over multiplying dividers).
- Scan path: title → primary action → grid body → paging — call out when
  secondary chrome competes with the primary task (Fluent hierarchy).
- Write **only defects**, ranked P0 / P1 / P2 using the table in this skill.
- No praise, no rewrite of IA/routes/APIs, no “make it distinctive.”
- Return exactly the punch-list template. If nothing is P0/P1, say STOP.

## Background capture (hours-long queue)

**Capture** (no critic) for many pages — run in terminal, resume-safe:

```bash
set VISUAL_PAGE_KEY=users
node workspace/ui-visual-pass/run-visual-capture.mjs
# full studio queue (overnight):
node workspace/ui-visual-pass/run-visual-studio-queue.mjs
# or: set VISUAL_ROUTES=/studio/users,/studio/roles
```

Progress: `workspace/ui-visual-pass/progress.json` · PNGs: `workspace/ui-visual-pass/screenshots/`  
Then agent runs **critic subagent** per page on those PNGs (not inline in the runner).  
See [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md).

---

## Start here

1. Name the **one page** (route + pageKey if known). If the user named several, do them one at a time.
2. Load **one** UI shard for that surface (`ui-core` / `ui-toolbar` / `ui-grid` / `ui-dialog` / `crud-pages` / feature shard). Not the whole `docs/standards/` folder.
3. Open the living sample on `/studio/base-components` for any control you will touch.
4. Run the loop below. Max **3** rounds.

## Parent role (every round)

Interact in the browser first (click, type, submit). A still is not
verification, but the critic only sees stills — so capture the states
that matter (happy, empty/error/loading, narrow if layout is in scope).

Do **not** write the punch list yourself. Wait for the critic subagent.

Punch list ranks:

| Rank | Ship block? | Examples |
|------|-------------|----------|
| **P0** | Yes | Truncation, clipped chrome, missing required toolbar/grid/dialog piece, **toolbar controls overlapping** (fix platform `PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS` / `index.css` — see `appendo-qa-ui-responsive-pass` §List toolbar), unreadable contrast, broken hit target, empty viewport, control that is not a Base Component |
| **P1** | Yes this pass | Hierarchy/scan path, density vs siblings, alignment, incomplete empty/error/loading, Color-it missing on small meaning (icons/badges), RTL/culture break, obvious mobile break, **stacked parallel rules** (card border + per-row `divide-y` + section `border-t` + panel borders — reads as a fence of horizontal lines; prefer one section break and whitespace between fields) |
| **P2** | No | Taste nits, 2px fidgeting, copy wordsmithing, decorative motion |

If the list is empty or **only P2** → **STOP**. Do not invent work.

## Loop

Copy and keep this checklist in the turn:

```
Visual pass:
- [ ] Round 1 capture
- [ ] Round 1 P0/P1 patched + re-check
- [ ] Round 2 capture (only if P0/P1 remain)
- [ ] Round 2 patched + re-check
- [ ] Round 3 or STOP
```

**Capture** (browser tools, not a single screenshot):

- Happy path, end to end (click, type, submit, navigate) — a still is not verification.
- Empty / error / loading when the change can hit them.
- Desktop. Add a narrow viewport only if layout/toolbar/grid is in scope.
- Related routes that share the state you touched.

**Patch**

- P0 + P1 only. Minimal diff. English copy only.
- Base Components first. Match the living sample (component, props, size, intent).
- Semantic color on **small** surfaces (text, icons, badges). No page/panel washes.
- **Avoid rule stacking:** one outline per card/panel is enough; do not add `divide-y` on every field row when the shell and footer already draw borders. Separate body vs footer with **either** a single `border-t` **or** a light tonal band — not both plus row dividers.
- Do not change product locks, routes, IA, or APIs unless the defect is “this control is the wrong catalog piece.”
- Do not fill charts/tables with fake rows. English empty-state is correct.

**Re-check** the same flows. Hunt regressions on sibling pages.

**Stop when** any is true:

- A round finds no P0/P1.
- Round 3 is done.
- Remaining items need an operator product decision (write them down; do not guess).

## Punch-list template (internal)

Use this shape before editing. Do not dump it on the operator unless they ask.

```
P0
- …
P1
- …
P2 (ignore this round)
- …
```

## Finish

Tell the operator, in order:

1. What was actually wrong in the screenshot (one short sentence).
2. What changed (few bullets).
3. What you stopped on (P2 or product questions).
4. Which states you verified in the browser.

No Gemini paste, no “design system lecture,” no extra markdown files.
