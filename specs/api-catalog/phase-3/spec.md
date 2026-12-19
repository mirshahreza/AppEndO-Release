# API Catalog for EndO — Phase 3 (`search_help`)

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 3) |
| **Status** | `Approved` |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |
| **Scope** | How-to answers from docs, in-app help strings, and operation descriptions |

## Feature Goal

When the user asks how something works (not to run an action), EndO uses `search_help` to return ranked excerpts with references. Undocumented questions are logged in `base_api_help_search_gaps`.

## Success Criteria

- [ ] SC-1: `search_help` is registered in the OpenAPI capability pack and allowed in Ask mode.
- [ ] SC-2: Results include only sources whose audience matches the user (user / admin / developer).
- [ ] SC-3: `docs/archive/` is excluded; folder defaults match #321 unless front-matter overrides.
- [ ] SC-4: Zero-hit authenticated searches with query length ≥ 3 append a gap row.
- [ ] SC-5: Unit tests cover audience rules and at least one real doc hit.

## Out of Scope

- Phase 4 package lifecycle hooks, Phases 5–6 external connections (remain on #321).