# Mode: polish

Deliberately soften a **working** surface — approachable, airy, slightly warmer — inside every lock. Not a rebrand and not decoration. Grounded in Material 3 Expressive tactics and soft-SaaS practice, mapped to AppEndO tokens. Tactics cheat sheet: [`references/playful-polish-tactics.md`](../references/playful-polish-tactics.md).

## Playbook (in order)

1. **Anchor.** One route or one dialog; state the one thing that should feel easier afterwards. Load one shard.
2. **Hierarchy and air** (Fluent proximity): related controls closer, sections separated by whitespace before borders; one boundary per group (`FormSection` + `divided`) instead of stacked `divide-y`, card borders and footer rules; nudge local density down one step (`gap-1` → `gap-2`) while keeping toolbar `h-14` and grid contracts; the primary action wins the scan path.
3. **Soft depth.** Surfaces stay flat and neutral; raise one interactive layer only where it helps affordance (`SHADOW_RAISED` on clickable cards or chips, `SHADOW_FLOATING` only for overlays already in the pattern). No neumorphism, blur stacks or pastel full-bleed backgrounds.
4. **Color-it warmth** (`ui-core.md` §Color it): section ink bar + light wash on `FormSection`; hue on an icon only when the icon is the category marker; status and identity on badges and small chips — never row backgrounds.
5. **One hero moment** per screen at most (empty-state art, welcome panel, success step or the primary action cluster). No natural hero → skip; polish through hierarchy only.
6. **Motion, lightly.** Respect `prefers-reduced-motion`; 150–250 ms opacity/transform on hover and focus already supported by Base Components; no bounce on fades; no looping animation on lists.
7. **Copy and empty states.** Empty and error say what to do next, in sentence case; button labels match their toast outcomes ("Save changes" → "Saved"). Translation keys only.
8. **Touchstone and verify.** Guards green; rubric R1–R14 against the running page; happy path plus the empty / loading / error states you touched; one sibling route that shares the pattern. Optional: one critic round on fresh screenshots.

## Reads as fake, not friendly

- Emoji, stickers or cartoon art on Studio admin.
- Lavender or cream page fills, glassmorphism stacks, generic gradient heroes.
- Pills everywhere — breaks grid alignment and toolbar density.
- Competing hero moments (animated header + loud empty state + glowing buttons).
- New shadows or radii that bypass the token owners (the guards will fail them).

## Finish

As in [`SKILL.md`](../SKILL.md) §Finish, plus what you deliberately did **not** do (brand, type, global radius, shell).
