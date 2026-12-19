# Data model query surfaces (DMQ)

> Spec for shipped `searchRole` / `filterRole` / `extensions.querySurfaces`. Implementation lives under Data API + Data Studio modeler; this folder is the contract summary for agents.

## Status

Server + modeler for **DMQ-1…3** are shipped. **DMQ-4** (query-surface bindings UI / Access Assistant) and **DMQ-5** (package export + Bases `presetId`) remain follow-ups tracked on [#319](https://github.com/mirshahreza/AppEndO/issues/319).

## Contracts

| Surface | Where | Notes |
|---------|--------|--------|
| Column `searchRole` | `studioMeta` columns (`basic` / `advanced` / off) | Drives searchable fields in list toolbar / CrudSet |
| Column `filterRole` | same | Allowlisted filter fields for Where Builder / `edgeModelListWhere` |
| `extensions.querySurfaces` | Edge model studio-meta JSON | Named presets (`forced` / `mandatory` / `user`) merged by executor |
| Query-surface bindings | Control-plane grants on presets | Principal-visible presets; Access Assistant wizard is DMQ-4 |

Zod: `src/shared/api/contracts/data-api/querySurfaces.ts` · column roles: `studioMeta.ts`.

## Merge order (locked)

`defaultWhere ∧ forcedPresets ∧ mandatoryPresets ∧ userPresets ∧ listWhere ∧ search` → then **Record Policy**.

## Standards pointers

- [`docs/standards/data-studio.md`](../../docs/standards/data-studio.md) — executor / list query
- [`docs/standards/data-studio-modeler.md`](../../docs/standards/data-studio-modeler.md) — Presets + column search/filter roles UI
- [`docs/standards/data-model.md`](../../docs/standards/data-model.md) — studio-meta identity
- `projectStandards` ids: `data-studio.query-surfaces`, `data-studio.column-search-filter-roles`
