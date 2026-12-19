# Developer getting started

This guide helps engineers clone AppEndO, run it locally, and make a first change safely. Canonical coding rules live in [AGENTS.md](../../AGENTS.md) and [standards/INDEX.md](../standards/INDEX.md)—this document does not duplicate them.

## Prerequisites

- **Node.js 22**
- A **control-plane database** (SQL Server recommended; PostgreSQL common for dev seeds)
- Git
- Optional: local SQL Server when `ci:local` selects database checks (4–6); preview with `npm run ci:local:plan`

## Clone and install

```bash
git clone https://github.com/mirshahreza/AppEndO.git
cd AppEndO
cp .env.example .env
npm install
```

Public snapshots also ship from [AppEndO-Release](https://github.com/mirshahreza/AppEndO-Release).

## Run locally

**Install wizard (recommended first run):**

```bash
npm run dev
```

Open `http://localhost:3000/install` (or your `PORT`) and complete database + admin steps.

**Development seed (PostgreSQL CLI path only):**

```bash
npm run setup
npm run dev
```

Keep the primary clone on `main`. Per issue, add sibling worktree `../AppEndO-wt-<N>` and set `PORT` before `npm run dev:ready` there (slots `1000–1019` — [AGENTS.md](../../AGENTS.md) § Issue-first git and pull request).

## Verify health

- `GET /api/ready` — startup complete
- `GET /api/health` — liveness

`npm run dev:ready` waits up to 90s for ready status.

## Repository map (short)

| Path | Role |
| --- | --- |
| `src/features/` | Feature slices (UI + client logic) |
| `src/pages/` | Thin route entries |
| `src/widgets/` | Cross-feature composition |
| `src/shared/` | Shared UI/utilities (no feature imports) |
| `src/server/` | HTTP API, domain, services |
| `workspace/` | Runtime drafts (functions, designer, git) |
| `docs/standards/` | Constraint shards for agents and humans |

Detail: [project-structure.md](./project-structure.md), [architecture-overview.md](./architecture-overview.md), generated [CODEBASE_INDEX.md](../ai/CODEBASE_INDEX.md).

## First contribution workflow

1. Open a **GitHub issue**, add **`../AppEndO-wt-<N>`** and branch `issue/<N>-<slug>` per [AGENTS.md](../../AGENTS.md) (primary stays on `main`; one issue = one PR).
2. Load **one standards shard** for your task from [INDEX.md](../standards/INDEX.md).
3. Implement with **FSD downward imports** only.
4. Before merge, run **`npm run ci:local`** locally (only required checks for your branch; never GitHub Actions in this repo).
5. Squash merge with `[skip ci]` commits; report CI results in PR body.

Critical subset for a quick signal:

```bash
npm run test:critical
```

## AI-assisted development

- Cursor reads [AGENTS.md](../../AGENTS.md) automatically.
- Use `get_feature_graph({ pageKey })` / CODEBASE_INDEX before editing locked pages.
- In-app agent + inbound MCP: [ai-and-mcp-dev.md](./ai-and-mcp-dev.md).

## Next reads

- [coding-standards.md](./coding-standards.md)
- [testing.md](./testing.md)
- [deployment.md](./deployment.md)
- [faq-dev.md](./faq-dev.md)