# AppEndO feature list

Status legend: **Shipped** — in current MVP codebase · **Beta** — usable with known gaps · **Planned** — on roadmap (see GitHub issues).

This table is a **product** view. For extraction from `src/features/`, see also [appendo-features.md](../appendo-features.md).

## Summary by domain

| Domain | Capabilities | Status |
| --- | --- | --- |
| Identity & access | Login, register, password reset, email verify, users, roles, JWT sessions (HttpOnly cookies), lockout, OAuth/OIDC identity packs, Individual/Company profiles, function access control, record policy | Shipped |
| Admin studio | Home dashboard, pin-to-home, navigation, platform settings, user/role management, Theme Designer, in-app notifications | Shipped |
| Data | Data sources, schema introspection, Base Info, org/geo, attributes, Data Studio, SQL Console, Data API, UiSpreadsheet base component | Shipped |
| Development | Idea Foundry, Component Designer, Base Components catalog, CRUD Set, Server Functions, API Talk, Developer Reference, My APIs, Git workspace, Auto-CRUD wizard | Shipped / Beta |
| Packages | Install, build, export ZIP, package hub, Libraries, Platform Transfer, Package Studio artifact kinds | Shipped / Beta |
| Operations | Cache, application logs, jobs, scheduled tasks, background work, health/readiness, File Manager | Shipped |
| Portals & routing | Culture-aware URLs, portals, navigations, page modules, vertical apps | Shipped |
| AI & assistant | AppEndO agent (Ask/Plan/Agent), chat history, 16 built-in MCP packs, designer-local AI, inbound MCP host | Shipped |
| Collaboration | Feedback, work items, human workflows (assignment, four-eyes, escalation, OOO, dead-letter), notifications | Shipped / Beta |
| Files | File Manager, workspace assets | Shipped |
| Platform setup | Install wizard, boot, PWA settings, profile, scoped settings | Shipped |

## Identity & security

| Feature | Status | Notes |
| --- | --- | --- |
| Local username/password auth | Shipped | Dev and production |
| Registration / verify email | Shipped | Controlled by auth settings |
| OAuth/OIDC (Google, GitHub, Entra, generic OIDC) | Shipped | Identity provider **packages** |
| SAML SSO | Planned | See identity roadmap issues |
| Login As (admin) | Shipped | Audited; requires access |
| Session list / revoke | Shipped | User and admin surfaces |
| Credential vault (secrets at rest) | Shipped | `APPENDO_CREDENTIAL_MASTER_KEY` |

## Data layer

| Feature | Status | Notes |
| --- | --- | --- |
| SQL Server control plane (default) | Shipped | Recommended production path |
| PostgreSQL / MySQL / SQLite control plane | Shipped | Install wizard |
| Multiple edge data sources | Shipped | PG, MySQL, SQL Server, … per connector support |
| Data Studio modeler + Data API | Shipped | REST operations from models |
| Auto-CRUD wizard | Beta | Generates Server Functions / routes from tables |
| Prisma on control plane | Legacy | New tables use Sequelize per platform standards |

## Extensibility

| Feature | Status | Notes |
| --- | --- | --- |
| Server Functions (TypeScript) | Shipped | Workspace under `workspace/server-functions/` |
| OpenAPI per function + `/api/docs` | Shipped | Exposure settings apply |
| Component Designer + publish | Shipped | Page modules pinned by version |
| ZIP plugins / vertical apps | Shipped | installed from their own ZIPs |
| Package marketplace | Planned | Distribution model evolving (p-42 area) |

## AI

| Feature | Status | Notes |
| --- | --- | --- |
| In-app chat (Ask/Plan/Agent) | Shipped | Settings: models, providers |
| Built-in MCP packs (16) | Shipped | Files, git, data, designer, … |
| Remote MCP servers | Shipped | Allowlist and HTTP guards |
| Inbound MCP (`/api/mcp`) | Shipped | One key per program, with the access of its user |
| Managed apply / rollback (agent) | Shipped | Proposal path for functions/layouts |

## Operations & deployment

| Feature | Status | Notes |
| --- | --- | --- |
| Install wizard | Shipped | DB, admin, email, cache |
| Multi-node roles (service/platform/worker) | Beta | See [multi-node-deployment](../architecture/multi-node-deployment.md) |
| Git workspace in studio | Shipped | Commit/push to configured remote |
| Scheduled tasks + job runs | Shipped | Retry, cancel, logs |
| Docker compose draft (release) | Beta | Not production default |

## Roadmap themes (not exhaustive)

- SAML and enterprise SSO depth
- Public package marketplace
- Culture engine enhancements
- Continued private-vertical / vertical app parity

Track open work: [issues labelled `release:current`](https://github.com/mirshahreza/AppEndO/issues?q=is%3Aopen+label%3Arelease%3Acurrent).

## How to use this list

- **Admins** — Pair this table with [overview.md](./overview.md) and [how-to catalog](../how-to/README.md).
- **Buyers / architects** — See [compare/decision-matrix.md](../compare/decision-matrix.md).
- **Developers** — Implementation detail in [developer/architecture-overview.md](../developer/architecture-overview.md) and standards shards under [standards/INDEX.md](../standards/INDEX.md).