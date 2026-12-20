# Mode: review

Defect loop for **one** surface at desktop width: capture → external critic → patch P0/P1 → recapture. Formerly the visual pass. Critique always comes from the critic step in [`SKILL.md`](../SKILL.md); never self-critique the pixels.

## Start

1. Name one surface (route + `pageKey`). Several → queue them; finish one before the next.
2. Load one shard for it, and open the living sample for any control you will touch.
3. Copy the checklist into the turn:

```
Review — <route / pageKey>
- [ ] Round 1 capture
- [ ] Round 1 critic → punch list
- [ ] Round 1 P0/P1 patched + re-check
- [ ] Round 2 (only if CONTINUE)
- [ ] Round 3 or STOP
- [ ] Guards green
```

## Capture

- Interact first: click, type, submit, navigate. Then capture happy path, and empty / error / loading when the surface can reach them.
- Desktop (1280 or the pane's width). Add a narrow shot only when the layout itself is in scope — otherwise that is responsive mode.
- Wait for data before the shot: a frame showing only "Loading…" invalidates a STOP.

## Critic checklist (add to the prompt)

- Hierarchy (Fluent 2 layout: proximity and spacing): related controls closer, sections separated by whitespace before extra rules; the primary action visually dominant over secondary chrome (rubric R3).
- **Stacked parallel rules** — per-row dividers inside bordered cards plus section borders plus panel outlines — are P1 (R5).
- Toolbar and footer order, labels and color count (R4, R8, R9).
- Scan path: title → primary action → content → paging.

## Patch

- P0 and P1 only, minimal diff, translation keys for any copy.
- Base Components first; match the living sample.
- Semantic color on small surfaces only; no page or panel washes.
- One outline per card or panel; separate body and footer with either one border or one tonal band — not both plus row dividers.
- Do not change routes, IA or APIs unless the defect is "this is the wrong catalog piece".
- Re-check the same flows, then look at one sibling page that shares the pattern for regressions.

## Stop

- The critic returns STOP (no P0/P1), or
- round 3 is done, or
- what remains needs an operator decision (write it down).

Then run the guards and finish as in [`SKILL.md`](../SKILL.md) §Finish.
