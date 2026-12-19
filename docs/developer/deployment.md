# Deployment (developer guide)

AppEndO is **self-hosted**. Production shape is typically a Node process running `dist/server.cjs` (or `npm run start:local`) behind a reverse proxy, with SQL Server (recommended) or another supported control-plane database.

Operators: [../architecture/multi-node-deployment.md](../architecture/multi-node-deployment.md), release doc: [../release/appendo-release.md](../release/appendo-release.md).

## Build

```bash
npm run build:app
```

Produces client assets and `dist/server.cjs`. Server build keeps npm packages external—`node_modules` required on host.

## Configuration

- **`settings.json`** (local path per install) — node capabilities, default data source blob, feature flags
- **Environment** — `PORT`, `APPENDO_CREDENTIAL_MASTER_KEY`, database URLs, optional Redis
- **Secrets** — recoverable secrets in credential vault; rotate per root README openssl/runbook

## Production startup

```bash
npm run start:local
```

Verify:

- `GET /api/health`
- `GET /api/ready` (full boot)

## Database

- Apply migrations/scripts per install wizard or upgrade path for your engine
- Backup control-plane before upgrades
- Edge sources: manage separately

## Multi-node

Roles:

- **Service** — HTTP API and static client
- **Platform** — studio-heavy workloads (optional split)
- **Worker** — jobs and scheduled tasks

Sticky sessions or shared cache (Redis) may be required depending on features enabled. Proxy TLS termination recommended.

## Docker

AppEndO-Release ships a **draft** `docker-compose.yml` (often PostgreSQL). SQL Server remains recommended for production; validate health on clean volume before claiming production readiness.

## Release cut (official)

Use `appendo release` orchestrator skill ([appendo-release-cut](../../.claude/skills/appendo-release-cut/SKILL.md)) for tagging and built artifacts to **AppEndO-private-vertical-Built** / release repos—not for routine tenant deploys.

## Security hardening

- Set credential master key; disable default accounts
- Restrict studio network access
- Review MCP and Server Function exposure ([api-exposure.md](../standards/api-exposure.md))
- Keep Node 22 LTS patched

## Related

- [../product/settings-and-security-user.md](../product/settings-and-security-user.md)
- [testing.md](./testing.md) — prod startup check in `ci:local`