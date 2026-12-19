# Project structure

High-level map of the AppEndO repository. Refresh navigation with `npm run codegen:ai-index` → [CODEBASE_INDEX.md](../ai/CODEBASE_INDEX.md).

## Top level

| Path | Purpose |
| --- | --- |
| `src/` | Application source (client + server colocated) |
| `docs/` | Human and agent documentation |
| `specs/` | Feature specifications (SDD) |
| `scripts/` | Tooling, CI, migrations, codegen |
| `workspace/` | Runtime workspace on disk (functions, designer exports, git) |
| `culture-packs/` | Locale overlays |
| `packages-storage/` | Installed package payloads and libs |
| `.github/workflows/` | Deploy workflow (CI disabled in repo settings) |

## `src/` layout

| Directory | Contents |
| --- | --- |
| `src/features/<feature>/` | Route UI, hooks, feature API clients |
| `src/pages/` | Page loaders wired to router |
| `src/widgets/` | Multi-feature composition |
| `src/shared/` | Design-system helpers, generic hooks |
| `src/server/domain/` | Domain models and repositories |
| `src/server/services/` | Orchestration, integrations |
| `src/server/routes/` or controllers | HTTP wiring |
| `src/config/` | Registry, standards index, platform config |
| `src/core/` | Cross-cutting core (e.g. AI orchestrator) |

**Import rule:** features ↓ shared only; widgets may import features; pages stay thin.

## Configuration and registry

- **Route bindings**: `src/config/platform-registry/route-bindings/*.json`
- **Page manifests / edit locks**: `docs/ai/page-edit-locks.json`
- **Machine standards**: `src/config/projectStandards.ts` mirrors `docs/standards/`

Use `get_feature_graph({ pageKey })` when touching a registered page.

## Server Functions workspace

- Index: `workspace/server-functions/index.json`
- Custom TS: `workspace/server-functions/custom/*.ts`
- Generated Data API handlers linked from Data Studio metadata

## Tests

- Unit/integration: colocated `__tests__` and `*.test.ts`
- Guards: `test:ci:guards`
- Auth e2e: under `src/server/services/auth/__tests__/`

See [testing.md](./testing.md).

## Specs and plans

Feature work is tracked in **GitHub issues**, not a `plans/` folder. Approved specs live under `specs/<feature>/`.

## Related

- [architecture-overview.md](./architecture-overview.md)
- [coding-standards.md](./coding-standards.md)
- [src/ARCHITECTURE.md](../../src/ARCHITECTURE.md)