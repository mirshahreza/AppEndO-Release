# API Catalog for EndO — Phase 2 Wave 4 Implementation Tasks

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` (Phase 2, wave 4) |
| **Spec reference** | `specs/api-catalog/phase-2/spec.md`; leftovers of `wave-2-tasks.md` |
| **Status** | `Done` |
| **Issue** | [#581](https://github.com/mirshahreza/AppEndO/issues/581) |

Same contract as waves 1 and 2: read each handler before describing it, risk floor (a change is never `read`),
en/fa/ar title and examples, plumbing / file / chat-excluded routes marked in `nonOperationRoutes.ts`.

## Scope

From the wave-2 "left undescribed" list: platform layout (portals, navigation, mounts, shells, page modules,
shell rules, route bindings, cultures, web fonts), cache, PWA, workflow secret references and the business
hours calendar. Settings-class: every change is `sensitive`.

| Module | Operations |
| --- | --- |
| Portals | duplicate, add a page to the menu, delete |
| Navigation | list, read, rename, delete |
| Mounts, shells, page modules, shell rules, route bindings | list, read, delete |
| Cultures, web fonts | cultures (read), fonts list, set font script, delete font |
| PWA | reset an icon |
| Cache | settings, status, entries (read); clear all, evict one key |
| Workflow secrets | list (names only), delete |
| Business hours | read, replace |

**Not operations:** runtime and renderer loads (`page-bundle`, `runtime-config`, `published-*`, `pwa/config`) are
`plumbing`; logo / font / icon uploads, the icon file and the mount export download are `binary`; a raw cache
value (`GET /api/cache/:key`, not redacted) and creating or editing a workflow secret (stores the value) are
`chat-excluded`.

**Left undescribed on purpose** (pinned in `scripts/ci/__tests__/apiCatalogWave4.test.ts`): whole-document
creates and updates of portals, navigation, mounts, shells, page modules, shell rules and route bindings (made in
their editors), mount export discover / preview, the experience manifest read and compile, the cultures write,
and the cache settings write and test (they carry the Redis password).

## Tasks

- [x] `src/server/routes/platform-admin.routes.descriptions.ts` (35 operations), registered in `builtInOperations.ts`
- [x] Plumbing / binary / chat-excluded marks
- [x] en / fa / ar titles and examples; `codegen:culture-bundles`
- [x] Tests: coverage leftovers, sensitive changes, composite `run()` bodies, 12 search prompts
- [x] Baseline rewritten: 355 → 306 routes (the four #582 quota routes are described too)
- [x] `npm run ci:local`

## Notes

- `core.platform.duplicatePortal` and `core.platform.renameNavigation` have their own `run()`: the route takes
  the new segment / id in the body under the same name as the path parameter.
- The secret-reference list returns names, labels and whether a value is stored; never the value.
