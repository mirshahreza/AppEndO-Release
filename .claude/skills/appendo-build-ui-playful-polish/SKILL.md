---
name: appendo-build-ui-playful-polish
description: >-
  Soft, friendly “playful polish” for AppEndO Studio surfaces within locked
  tokens and Base Components — airy spacing, gentle elevation, semantic Color-it,
  one hero moment, restrained motion. Use when the operator says خوشگل,
  خوشگل سازی, گوگولی, گوگولی سازی, playful polish, soft UI, friendly chrome,
  cute admin, Material-like warmth, or @appendo-build-ui-playful-polish. Do NOT
  use for defect-only screenshot loops (appendo-qa-ui-visual-pass), new brand /
  type / palette (appendo-build-frontend-design), responsive tiers
  (appendo-qa-ui-responsive-pass), or optimization axes.
---

# UI playful polish

**Playful polish** = approachable, soft, slightly “Material-expressive” warmth
on **dense admin chrome** — not a rebrand and not childish decoration.

Ground in [Material 3 Expressive tactics](https://m3.material.io/blog/building-with-m3-expressive)
and **soft SaaS** practice (muted surfaces, rounded components, gentle depth,
color reserved for meaning) — then **map every choice** to AppEndO shards:
[`ui-design-system.md`](../../docs/standards/ui-design-system.md),
[`ui-core.md`](../../docs/standards/ui-core.md), Base Components living samples.

## vs sibling skills

| Skill | Role |
|-------|------|
| **This skill** | Deliberately **sweeten** a surface: spacing, hierarchy, small accents, one focal moment |
| [`appendo-qa-ui-visual-pass`](../appendo-qa-ui-visual-pass/SKILL.md) | **Defect** loop; external critic; no “make it distinctive” |
| [`appendo-build-frontend-design`](../appendo-build-frontend-design/SKILL.md) | **New visual identity** (type, palette, marketing risk) — **not** Studio admin |
| [`appendo-qa-ui-responsive-pass`](../appendo-qa-ui-responsive-pass/SKILL.md) | Viewport/toolbar collapse — not aesthetic direction |

You may **finish** with a visual pass (critic subagent) if the operator wants
verification; do not skip Base Components / token locks while polishing.

## Non-stop sessions

Plan → patch → browser check in one flow. Optional checkpoint:
`workspace/build-sessions/appendo-build-ui-playful-polish-<slug>/progress.json`
— [`BACKGROUND-BUILD.md`](../BACKGROUND-BUILD.md).

Capture batch (many routes): `node workspace/ui-visual-pass/run-visual-capture.mjs`
then optional critic per [`appendo-qa-ui-visual-pass`](../appendo-qa-ui-visual-pass/SKILL.md).

---

## Locks (never break)

1. **Base Components only** — match `/studio/base-components` (component, props, size, intent).
2. **No new brand** — no custom fonts, no parallel palette, no page/panel color washes.
3. **Semantic color on small surfaces** — icons, badges, labels, ink bars; Tier 2/3 per design-system.
4. **Named radius & shadow** — `rounded-*` via `--app-radius-*`; `SHADOW_*` from `surfaceClasses.ts` only.
5. **English-only** production copy; `npm run hygiene:english-copy` before merge.
6. **Admin shell geometry lock** — do not resize sidebar/header/logo unless the operator explicitly asked for a shell fix **and confirmed** in-session (`ui-core` §Admin shell geometry lock).
7. **FSD** — pages thin; no feature→feature imports.

Deep tactics cheat sheet: [references/playful-polish-tactics.md](references/playful-polish-tactics.md).

---

## Playbook (apply in order)

### 1. Anchor the surface

- One **route + pageKey** (or one wizard/dialog). If the user named several, queue them; polish **one at a time**.
- State the **single job** of the screen in one sentence (what should feel easier after polish?).
- Load **one** UI shard for that surface (`ui-toolbar` / `ui-grid` / `ui-dialog` / `crud-pages` / feature shard).

### 2. Hierarchy and air (Fluent proximity + soft SaaS)

- **Related controls closer; sections separated by whitespace** before adding borders
  ([Fluent layout — proximity](https://fluent2.microsoft.design/layout)).
- Prefer **one** section boundary per group (`FormSection` + `divided`) over stacking
  `divide-y`, card borders, and footer rules (same anti-pattern as visual-pass P1).
- Nudge density **down one step** where safe: `gap-1` → `gap-2` in local stacks;
  keep toolbar `h-14` and grid contracts intact.
- Ensure **primary action** wins scan path (toolbar create/save vs secondary filters).

### 3. Soft depth (tonal + elevation, AppEndO tokens)

- Default surfaces stay **flat/neutral**; raise **one** interactive layer when it helps affordance:
  `SHADOW_RAISED` on cards/chips that are click targets; `SHADOW_FLOATING` only for overlays already in pattern.
- Do **not** add neumorphism, heavy blur stacks, or pastel full-bleed backgrounds.

### 4. Color-it warmth (meaning-first)

Follow [`ui-core.md`](../../docs/standards/ui-core.md) §Color it:

- Section **ink bar** + light wash on `FormSection` (already canonical — align weak pages to Portals gold sample).
- Icons beside titles: `ICON_LABEL_ROW_CLASS` / `gap-2` + hue when the icon **is** the category marker.
- Status/identity: badges and small chips — not row backgrounds or grid zebra candy.

### 5. One hero moment (M3 “invest where it matters”)

Per screen, at most **one** expressive focal point:

- Empty state illustration area, welcome panel, success step, or primary CTA cluster.
- Everything else stays **quiet** so the hero reads intentional, not noisy.

If the surface has no natural hero, **skip** this step — polish via hierarchy only.

### 6. Motion (expressive-lite)

- Respect `prefers-reduced-motion`.
- Prefer **150–250ms** opacity/transform on hover/focus already supported by Base Components;
  do not add bounce on fades (M3: spatial spring ≠ effects spring).
- No decorative animation loops on admin lists.

### 7. Copy and empty states

- Empty/error: **direction to act**, conversational sentence case — not apologies or vague “Something went wrong.”
- Align button labels with toast outcomes (`Save changes` → `Saved`).

### 8. Verify

- Browser: happy path + empty/error/loading touched by the diff.
- Regression peek at **one sibling** route sharing the same toolbar/grid pattern.
- Optional: one round of [`appendo-qa-ui-visual-pass`](../appendo-qa-ui-visual-pass/SKILL.md) critic on fresh screenshots.

---

## Anti-patterns (reads “fake googly”, not professional)

- Emoji, stickers, or cartoon assets on Studio admin (unless the brief is explicitly a consumer portal package).
- Lavender/cream **page** fills, glassmorphism stacks, or gradient hero templates from generic AI layouts.
- Rounding **everything** to pill shapes — breaks grid alignment and toolbar density.
- Competing hero moments (animated header + loud empty + glowing every button).
- New shadows/radius bypassing token owners.

---

## Finish message (operator)

1. What felt harsh before (one sentence).
2. What you changed (3–6 bullets — spacing, hierarchy, Color-it, hero, motion).
3. What you deliberately did **not** do (brand/type/global radius/shell).
4. Browser states checked.

No new markdown docs in `docs/` unless the operator asked.
