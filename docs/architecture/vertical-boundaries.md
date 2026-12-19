# Vertical boundaries: private-vertical and optional-product

private-vertical (`vertical`) and optional-product (`optional-product`) are product verticals built on AppEndO. Today both live inside `src/`
next to the core, and core code imports them directly. This page records the agreed direction
(tech-debt review, decision 5) and how the guard enforces it.

## Decision

| Option | What it means | Status |
| --- | --- | --- |
| **A. Cut core → vertical imports** | Core code never imports `vertical`/`optional-product` code. A vertical plugs in through an extension point: a registry in core that the vertical fills when it loads. Both verticals stay in this repo. | **Now** |
| **B. Separate the verticals** | AppEndO `main` no longer contains private-vertical or optional-product. Each vertical becomes its own package built against a published AppEndO core. | **Future goal** (agreed 2026-12-05). Option A is the first step. |

For option B two shapes are still open and will be chosen later:

- **b1** — one repository per vertical that depends on a versioned AppEndO core package.
- **b2** — a monorepo with separate workspaces (`packages/core`, `packages/private-vertical`, `packages/optional-product`) and
  separate builds, so `main` of the core workspace holds no vertical code.

## The rule

- Code outside the verticals must not import a vertical path (`vertical`, `optional-product`, `optional-product`, `private-vertical` in the
  folder or file name, see `isVerticalPath` in `src/shared/lib/verticalImportBoundaries.ts`).
- A vertical may import core.
- When core needs vertical behaviour (a toolbar, a dialog, a cell renderer, a boot step, a route), core
  defines a registry and the vertical registers itself. Core keeps working when nothing is registered.

## Extension points

| Extension point | Core side | Vertical side |
| --- | --- | --- |
| Server boot hooks | `src/server/verticals/serverVerticalModule.ts` (anonymous API paths, route mounting, boot data, bootstrap initialize, after listen, deferred warmup) | `src/server/domain/vertical/verticalProductServerModule.ts`, `src/server/domain/optional-product/optionalProductServerModule.ts` |
| Data API executor | `src/server/services/data-api/dataApiVerticalExtension.ts` (query lang, list/getOne overrides, row enrich, count cache, institutes logo, runtime policy, publish ensure) | `src/server/domain/vertical/verticalProductDataApiVerticalExtension.ts` registered from `installedServerVerticals.ts` |
| Client portal / soft-nav / shell | `src/app/platform/clientVerticalExtension.ts` (public routes & brand, soft-navigation policy, shell identity slots) | `src/domain/vertical/verticalProductClientVerticalExtension.ts` via `installedClientVerticals.ts` |
| Designer grid runtime | `src/domain/component-designer/designerGridVerticalExtension.ts` (composition-root re-export bridge for rich cells, list chrome, toolbars, dialogs, codegen) | `src/domain/vertical/verticalProductDesignerGridApi.ts` |
| Server leftover imports | `src/server/verticals/serverVerticalImportBridge.ts` | `src/server/domain/vertical/serverVerticalImportApi.ts` |
| Client leftover imports | `src/app/platform/clientVerticalLeftoverBridge.ts` | `src/domain/vertical/clientVerticalLeftoverApi.ts` |

The only core files allowed to name a vertical are the composition roots in
`VERTICAL_COMPOSITION_ROOTS` (`src/shared/lib/verticalImportBoundaries.ts`):
`installedServerVerticals.ts`, `serverVerticalImportBridge.ts`,
`installedClientVerticals.ts`, `clientVerticalLeftoverBridge.ts`,
`designerGridVerticalExtension.ts`, and `memberDossierDesignerPublishedShell.tsx` (pinned member dossier
designer page). optional-product stays inside
`private-vertical-product-exclude` markers on the server/client roots, so the private-vertical-only build drops it.

### Cut order (issue #351)

1. **Data API** — isolate `dataApiExecutor` / runtime policy / edge publisher behind the Data API registry.
2. **Client platform** — public portal, soft navigation, shell identity behind client registries.
3. **Designer grid** — largest knot (~76 baseline imports); after registry seams, cut imports from `domain/component-designer/*`.
4. **Remaining baseline** — server DB/boot/middleware/services and leftover client (inbox, users, culture, shared) via the leftover bridges; baseline file should stay empty of data rows.

## Enforcement

`src/shared/lib/__tests__/verticalImportBoundaries.test.ts` (part of `test:ci:guards`) fails on any new
core → vertical import. The imports that existed when the guard was added are listed in
`scripts/ci/vertical-import-baseline.txt`. Remove a line when you cut that import; never add one.

Where the baseline stands when the guard was added (219 imports in 74 files):

| Area | Imports | What they are |
| --- | --- | --- |
| `domain/component-designer` | 76 | Generic designer grid and toolbar hard-wire private-vertical dialogs, toolbars and cells |
| `server/*` boot and DB | ~70 | Boot steps, schema patches, warmups and installs call private-vertical/optional-product directly |
| `app/platform`, `app/routes` | 27 | Page loaders and route tables |
| other client code | ~45 | Auth, login brand, users list, layouts, inbox |

The server boot hooks cut 19 of them (219 → 200). Issue #351 then cut the Data API executor knot,
client portal / soft-nav / shell-identity imports, the designer-grid bridge, and the remaining
server/client leftover imports via composition-root bridges. The baseline data rows should stay
empty; the guard still fails on any new core → vertical import.
