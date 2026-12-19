# AppEndO Architecture

Source of truth for how code is organized, where logic belongs, and how to extend the system without reintroducing monoliths.

## Architectural Philosophy

AppEndO follows **Feature-Sliced Design (FSD)** on the client and a mirrored **Domain + Services** split on the server.

| Layer | Responsibility | Must not |
| --- | --- | --- |
| **Widgets** (`src/widgets/`) | Screens and shell parts that combine two or more features | Hold business logic of their own |
| **Features** (`src/features/`) | Page UI, hooks, modals, grid/toolbar composition | Call DB, read files, or embed business rules |
| **Shared** (`src/shared/`) | API client, query hooks, contracts, reusable UI primitives | Own feature-specific workflows |
| **Server domain** (`src/server/domain/`) | Pure types, validation, repositories, algorithms | Orchestrate HTTP, locks, or multi-step workflows |
| **Server services** (`src/server/services/`) | Thin orchestration, HTTP mapping, dependency wiring | Grow into multi-concern god modules |

**Dependency direction:** Features → Shared API → Server routes/controllers → Services → Domain. Domain never imports from services or features.

Legacy infrastructure that predates the split (e.g. `src/core/packages/PackageFileStore`) remains as low-level I/O helpers; new orchestration lives under `src/server/services/`.

## Client folders as they are

This table describes the code as it stands, not only the target. Where the two differ, the gap is listed under *Known gaps*.

| Folder | What lives there | New code goes here when… |
| --- | --- | --- |
| `src/app/` | Router, route guards, lazy page table (`app/routes/lazyPages.tsx`), platform resolvers that map a page key to a component | you add a route or a page key |
| `src/pages/` | Thin route entries, mostly public private-vertical pages (login, registration, inquiry) | a route needs an entry file and nothing else |
| `src/widgets/` | Composition of features. `data-studio/` (Data Studio + record-policy editor), `portal-navigations/` (Portals + navigations editor), `studio-shell/` (providers from several features for the Studio shell) | one screen needs a second feature's UI |
| `src/features/<slice>/` | One feature: workspace, page view, hooks, grids, modals | the code serves one feature |
| `src/shared/` | API client, query hooks, contracts, UI primitives, cross-feature helpers | two or more features use it and it has no feature workflow |
| `src/layouts/` | Admin, app, site and designer shells | you change the frame around pages |
| `src/contexts/` | App-wide React contexts (auth, theme, shell experience) | state is truly app-wide |
| `src/components/` | Legacy shell widgets (logo, loading, EndO panel) | never for new code; move what you touch to `shared/ui` or a feature |
| `src/hooks/` | Two app-wide hooks for the current user | prefer `shared/` or a feature for new hooks |
| `src/domain/` | Product verticals and engines: `vertical` (private-vertical), `optional-product` (optional-product), `component-designer`, `base-components` | the code belongs to one vertical or engine |
| `src/core/` | Code used by both client and server: AI tools, culture, database routing, packages, platform registry, logging | both sides need it |
| `src/server/` | Express app: routes → controllers → services → domain | it runs only on the server |
| `src/config/` | Static configuration and registries (navigation, page modules, brand assets) | it is data, not logic |

### How two features meet

A feature never imports another feature. When a screen needs both, the owning feature takes a **render prop** and a widget fills it:

```tsx
// features/data-studio — knows nothing about record policies
<EdgeModelModelerWorkspace renderRecordPoliciesDialog={renderRecordPoliciesDialog} … />

// widgets/data-studio/DataStudioPage.tsx — the only place both meet
<DataStudioFeaturePage
  renderRecordPoliciesDialog={(props) => <EdgeModelModelerRecordPoliciesDialog {...props} />}
/>
```

The route (`app/routes/lazyPages.tsx`) then loads the widget page. `src/shared/lib/__tests__/fsdImportBoundaries.test.ts` fails on any new cross-feature, feature→widget or shared→feature/widget import (baseline: `scripts/ci/fsd-import-baseline.txt`, now empty).

### Known gaps

The guard does not yet cover these; they are recorded debt, not a pattern to copy:

- `src/domain/` is not pure: about 235 files there import React (private-vertical and optional-product UI live under `domain/vertical` and `domain/optional-product`).
- About 24 files in `src/core/` import `src/server/`, so part of `core` is server-only.
- `src/shared/` imports `components/` (9 files) and `layouts/`, `contexts/` or `app/` (34 files); `src/features/` imports `layouts/` or `app/` (110 files).

## Directory Standards

### `src/server/domain/`

- Entity types, result unions, and option bags (e.g. `src/server/domain/package-domain/types.ts`).
- Repositories: read/write persistence with no workflow sequencing.
- Pure functions: conflict detection, registry building, script policy evaluation.

**Rule:** If a function needs locks, event emission, or “call A then B then rollback,” it belongs in a service—not domain.

### `src/server/services/`

- **Facade services** (e.g. `packages.service.ts`): map HTTP/controller inputs to operations, status codes, and response bodies.
- **Specialized services** (e.g. `src/server/services/package-runtime/`): one concern per file—registry, dependencies, install state, script policy, lifecycle coordination.
- **Gateways** (`gateways.ts`): adapt legacy/core I/O (file store, index locks) behind injectable interfaces for tests.

Controllers stay thin; they delegate to a single facade service per bounded context.

### `src/features/`

- `components/`, `hooks/`, `constants.ts`, `types.ts`, `utils.ts` per feature slice.
- Page hooks compose React Query mutations/queries from `src/shared/api/queries/`.
- No direct `fetch`—use shared API helpers.

### `src/shared/`

- `api/client.ts` — `apiRequest`, `ApiError`, formatting helpers.
- `api/queries/` — TanStack Query hooks and mutation functions.
- `api/contracts/` — DTO types shared with the UI.
- `ui/` — cross-feature components (`QueryErrorPanel`, form primitives).

## The “God Module” Anti-Pattern

We **decompose** modules that accumulate unrelated responsibilities (install + uninstall + graph + policy + locking in one file). The standard remediation is:

**Facade + specialized services** (Plugins reference implementation):

```
packages.service.ts          → HTTP-facing facade
packageLifecycle.service.ts  → Coordinator (install / uninstall / reinstall)
packageRegistry.service.ts   → Manifest selection, object registry, conflicts
packageDependency.service.ts → Dependency graph resolution
packageInstallState.service.ts → Install state machine + events
packageScriptPolicy.service.ts → DB script allowlist validation
gateways.ts                 → File-store / lock adapters
```

Domain holds algorithms and persistence; the **coordinator** only sequences steps and handles locks/rollback boundaries. Prefer `createXService(deps?)` and `getDefault…()` for production; inject mocks in tests via `resetDefault…()` + fresh coordinator.

**Do not** re-export monolith shims from `src/core/`—call the coordinator or inject services directly.

## Networking Standards

### `apiRequest` and query hooks

- All browser API traffic goes through `apiRequest` / `apiGet` / `apiPost` in `src/shared/api/client.ts`, which wraps `apiFetch` from `authSession.ts`.
- Parse failures and non-2xx responses throw **`ApiError`** with status, path, and body snippet—never return silent `undefined` for failed loads.

### `AuthContext` (no monkey-patching)

- Session state lives in `src/contexts/AuthContext.tsx` using explicit `apiGet` / `apiPost` and `registerAuthFailureListener`.
- **Do not** patch `window.fetch` or global `fetch` for auth headers or 401 handling—that logic belongs in `authSession.ts` (`apiFetch`, token refresh lock, `SessionExpiredError`).

### Error surfacing — `QueryErrorPanel`

List and workspace pages must **surface** query failures, not swallow them:

1. In the page hook: `isError` + `formatQueryError(error, fallback)` (or `formatApiErrorMessage` for mutations).
2. Expose `retryLoad…` via `refetch()`.
3. In the grid/view: render `QueryErrorPanel` with `message`, `detail`, `onRetry`, `isRetrying`.

See `useRolesPage`, `useCachePage`, and `RolesTableGrid` for the canonical pattern. Mutation errors may use toasts or inline form errors; **initial data load** failures always get a panel.

## How to Contribute

### Add a new CRUD feature (UI)

1. Add API contract types under `src/shared/api/contracts/<feature>/`.
2. Add `src/shared/api/queries/<feature>.ts` using `apiRequest` / React Query.
3. Create `src/features/<feature>/` with `hooks/use<Feature>Page.tsx`, components, and a `<Feature>Page.tsx` that the route table in `src/app/routes/lazyPages.tsx` loads. If the page also needs another feature's UI, add a render prop and a page in `src/widgets/<name>/` (see *How two features meet*).
4. Wire route in the app router; follow `AGENTS.md` and relevant `docs/standards/*` shards for grids, toolbars, and modals.

### Add a new server capability

1. Define types and repositories in `src/server/domain/<context>/`.
2. Add a focused `*.service.ts` under `src/server/services/` (or subfolder if multiple concerns).
3. Add or extend a facade service method; map errors to `HttpError` or structured `{ success: false, code }` bodies in the controller layer.
4. Register routes in `src/server/routes/` and controller in `src/server/controllers/`.

### Extend an existing “god-risk” area

Before adding 50+ lines to a service file, ask: *Is this a new concern?* If yes, extract a specialized service and call it from a coordinator—mirror the Plugins layout.

### Verification checklist

```bash
npm run ci:local   # the six local checks; GitHub Actions CI is off on purpose
```

Keep tests colocated (`__tests__/` next to domain or core modules). Reset singleton coordinators in tests when using `getDefault…()` helpers.

## Data layers

| Layer | Path | Role |
| --- | --- | --- |
| **Control plane** | `src/server/db/controlPlaneSequelize.ts` · `src/server/db/controlPlaneTableModels.ts` · `src/server/db/controlPlaneInit.ts` | `base_*` tables — auth, roles, settings cache, designer metadata |
| **Edge / runtime** | `src/core/database/EdgeDbRouter.ts` · `settings.json` `dataSources[]` | User-created data sources — CRUD-Gen, edge scripts, Oracle |

Do not query `base_*` through EdgeDbRouter. See [`docs/architecture/control-plane-vs-edge.md`](../docs/architecture/control-plane-vs-edge.md).

---

**Related:** `AGENTS.md` (always-on) · `docs/standards/INDEX.md` (one shard per task) · `/api/project-standards` (`src/config/projectStandards.ts`).
