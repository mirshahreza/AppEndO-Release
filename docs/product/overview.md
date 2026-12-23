# AppEndO overview

AppEndO is a **self-hosted enterprise application platform** that combines a back-office **studio**, a Node.js **runtime**, and **front-office portals** on one stack. Operators and builders manage users, data, workflows, packages, and integrations inside the studio; end users interact with culture-aware portals and vertical applications without studio access.

## Who it is for

| Audience | Typical goals |
| --- | --- |
| **Platform administrators** | Identity, security, settings, observability, package lifecycle |
| **Business operators** | CRUD on master data, work items, notifications, dashboards |
| **Builders / integrators** | Data Studio, Server Functions, Component Designer, workflows, Git workspace |
| **End users** | Portal pages, self-service forms, vertical apps (domain packages) |

AppEndO targets teams that need **custom business software** with **TypeScript/JavaScript extensibility**, not a website builder or a full ERP out of the box.

## Core concepts

### Control plane vs application data

- **Control plane** — Users, roles, settings, navigation, page modules, package registry, credentials vault metadata, and most studio configuration. Stored in the **default control-plane database** (SQL Server recommended; PostgreSQL, MySQL, and SQLite supported via the install wizard).
- **Edge / application data** — Records in **connected data sources** (additional SQL engines, and other connectors where supported). Accessed through Data Studio, Data API, and Server Functions routed by `EdgeDbRouter`.

Keeping this split clear helps you place schema changes and backups in the right place.

### Studio vs portals

- **Studio** (`/studio/…`) — Authenticated admin and builder experience: sidebar navigation, grids, designers, settings, Git, AI panel.
- **Portals** — Front-office experiences keyed by **culture**, **portal**, and **page** (see [experience routing](../architecture/experience-routing.md)). Product vertical apps (e.g. private-vertical when installed) ship portal-relative routes such as `~/…`, not links into Studio.

### Packages and extensions

Capabilities can ship as **ZIP packages**: themes, API extensions, page modules, culture packs, identity providers, MCP packs, and **vertical applications**. Install, enable, and export through the Packages hub. Contract details: [artifacts](../architecture/artifacts.md).

### Server Functions and Data API

**Server Functions** are TypeScript HTTP handlers (custom logic, integrations, generated Data API routes). **Data Studio** models tables and exposes REST-style operations. Aggregated OpenAPI is available at `/api/docs` when enabled.

### AI and MCP

The in-app **AppEndO Agent** supports **Ask**, **Plan**, and **Agent** modes with **built-in MCP capability packs** and optional remote MCP servers. An **inbound MCP host** (`/api/mcp`, one key per program with the access of its user) lets external clients (e.g. Cursor) use platform tools against a running instance.

## Platform areas (mental map)

1. **Identity & access** — Users, roles, function access, record policy, OAuth/OIDC packs, sessions in HttpOnly cookies.
2. **Data** — Data sources, Base Info, org/geo, attributes, Data Studio, SQL Console, UiSpreadsheet (packages may ship personal spreadsheet apps).
3. **Development** — Component Designer, Base Components, CRUD Set, Server Functions, Auto-CRUD wizard, Git workspace, Idea Foundry.
4. **Delivery** — Platform portals, navigations, page modules, culture packs, vertical apps.
5. **Operations** — Cache, logs, jobs, scheduled tasks, health/readiness, platform transfer.

Deeper feature inventory: [feature-list.md](./feature-list.md). Architecture: [appendo-architecture.md](../appendo-architecture.md) and [src/ARCHITECTURE.md](../../src/ARCHITECTURE.md).

## Related documentation

| Need | Document |
| --- | --- |
| First login and navigation | [getting-started-admin.md](./getting-started-admin.md) |
| Step-by-step UI tasks (174 tasks) | [../how-to/README.md](../how-to/README.md) |
| Contributor setup | [../developer/getting-started.md](../developer/getting-started.md) |
| Why AppEndO (positioning) | [../outreach/why-appendo.md](../outreach/why-appendo.md) |
| Glossary | [../governance/glossary.md](../governance/glossary.md) |