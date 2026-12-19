# Architecture overview (developers)

Summary of how AppEndO is structured at runtime and in code. **Source of truth** for depth: [src/ARCHITECTURE.md](../../src/ARCHITECTURE.md) and [docs/architecture/](../architecture/).

## Runtime shape

AppEndO ships as a **monolithic Node process** (Express) serving:

- REST and document APIs
- Static Vite-built client for studio and portals
- Server Function dispatch
- MCP inbound host (when enabled)
- Background job worker hooks (topology-dependent)

Multi-node deployments split **service / platform / worker** roles; see [multi-node-deployment.md](../architecture/multi-node-deployment.md).

## Client architecture

- **React + Vite** SPA
- **Feature-Sliced Design (FSD)** import rules: `features/` cannot import other `features/`; compose in `widgets/`; keep `pages/` thin
- **Base Components** catalog is the only approved control set for forms and chrome
- **Experience routing**: culture × portal × page ([experience-routing.md](../architecture/experience-routing.md))

## Server architecture

Typical request path:

```
HTTP route → controller/handler → service → domain repository → DB
```

- **Control-plane** data: Sequelize repositories on `controlPlaneSequelize` for new `base_*` tables
- **Edge data**: `EdgeDbRouter` / edge Sequelize to registered data sources
- **Prisma**: legacy control-plane usage—do not extend without explicit operator approval

Auth: JWT in **HttpOnly cookies**; function access + record policy enforced before business logic.

## Extension points

| Mechanism | Use |
| --- | --- |
| Server Functions | TypeScript HTTP handlers |
| Packages (ZIP) | Pages, APIs, themes, vertical apps |
| System extensions | Culture packs, identity providers, MCP packs |
| Workflows | Human tasks + durable runtime |
| Data Studio | Models → Data API routes |

Artifacts: [artifacts.md](../architecture/artifacts.md). Extensions vs packages: [system-extensions.md](../architecture/system-extensions.md).

## AI / MCP layer

Orchestrator in `src/core/ai/agent/`; MCP packs under `src/server/services/ai/mcp/`. Tools are gated by capability selection and HTTP allowlists. Standards: [ai-mcp.md](../standards/ai-mcp.md).

## Data and audit

Record-scoped history prefers **`base_record_events`** (`emitRecordEvent`) over new per-entity audit tables. See [record-event-log.md](../standards/record-event-log.md).

## Where to add things

| Need | Location |
| --- | --- |
| New studio page | `src/features/<name>/`, registry binding, standards shard |
| New API | `src/server/` domain + route registration |
| New package surface | Package manifest + `docs/packages/…` |
| Cross-cutting UI | `src/shared/` (no feature imports) |

## Related

- [project-structure.md](./project-structure.md)
- [appendo-architecture.md](../appendo-architecture.md)
- Product view: [../product/overview.md](../product/overview.md)