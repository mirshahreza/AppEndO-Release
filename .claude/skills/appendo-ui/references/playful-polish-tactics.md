# Playful polish — external tactics → AppEndO mapping

Research synthesis for agents. **AppEndO shards win** when anything below conflicts.

## Sources (read for intent, not copy-paste UI)

| Topic | Reference |
|-------|-----------|
| M3 Expressive overview | [Building with M3 Expressive](https://m3.material.io/blog/building-with-m3-expressive) |
| Motion character | M3 expressive motion: spatial vs effects springs (bounce on layout, not on alpha) |
| Soft admin aesthetic | Soft SaaS: muted canvas, gentle shadow, generous radius **on components**, color for semantics |
| Layout hierarchy | [Fluent 2 layout — proximity](https://fluent2.microsoft.design/layout) |

## M3 Expressive tactics → Studio admin

| M3 idea | Safe AppEndO translation |
|---------|---------------------------|
| Shape scale / mixed radii | Use existing `rounded-*` remapped by Appearance; consistent per component type, not random per row |
| Tonal elevation | Neutral surfaces + **one** raised layer; semantic washes only on `FormSection` / small chips |
| Hero moment | One focal empty/success/welcome block per screen |
| Expressive motion | Existing hover/focus transitions; no overshoot on opacity; honor reduced motion |
| Emphasis via container roles | `FormSection` tones, badge intents, toolbar primary `AppButton` — not new CSS variables |

## Soft SaaS ingredients → constraints

| Soft SaaS ingredient | Allowed | Blocked |
|----------------------|---------|---------|
| Airy layout | Whitespace between sections; `gap-2` field stacks | Shrinking data grids or hiding paging |
| Pastel mood | Light ink wash on section headers | Pastel page background |
| Gentle shadow | `SHADOW_RAISED` / `SHADOW_FLOATING` tokens | Ad-hoc `shadow-md` stacks |
| Rounded components | Tokenized `rounded-*` on cards/buttons already in pattern | `rounded-[Npx]` |
| Friendly copy | Empty states, hints, button labels | Marketing fluff in dense grids |

## Checklist (quick)

```
- [ ] Scan path: title → primary action → body → paging
- [ ] Section breaks: whitespace before extra borders
- [ ] Color-it on small meaning surfaces only
- [ ] ≤1 hero moment
- [ ] Motion subtle + reduced-motion safe
- [ ] Base Components parity with living sample
```
