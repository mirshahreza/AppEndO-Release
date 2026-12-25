# Multi-node deployment

Operator guide for splitting AppEndO across multiple processes. Runtime model and node capabilities are summarized below.

## Principles

| Topic | Decision |
|-------|----------|
| Node coordination | **None** — no discovery, cluster bus, or in-app load balancer |
| Shared infrastructure | One **database** (SQL Server, PostgreSQL or MySQL) · **Redis** (optional cache) |
| Service scaling | Multiple `service` nodes behind an **external** reverse proxy or cloud LB |
| Platform | Exactly **one** node with `platform` or `administration` capability |
| Worker | One node runs the jobs at a time. Nodes with `worker` compete for a lock in the database; the others wait to take over |

Nodes do not know about each other. Each process has its own `settings.json` (or env overrides) and connects to the same database.

## Typical topology

```
                 [ Reverse proxy / LB ]
                  /        |         \
         service-1    service-2    (optional)
                  \        |         /
                   \       |        /
                    [  Database  ]
                    [ Redis (opt.) ]

         platform (1×)          worker (1×)
              \                    /
               \                  /
                [  Database  ]
                [ Redis (opt.) ]
```

Default install: one Full node (`service`, `platform` and `worker` on one machine).

## Install several nodes

The install wizard asks for the node type first. Full and Production stand alone; Service and Worker join
an installation that already exists.

1. **Install the main node** (Full or Production) with the wizard. Use SQL Server, PostgreSQL or MySQL: a
   SQLite installation runs on one node.
2. **Prepare each new server.** Give it the same `APPENDO_CREDENTIAL_MASTER_KEY` as the main node, or it
   cannot read the saved passwords and keys. If packages are installed, give it the same
   `packages-storage` folder too (a copy, or a shared folder set with `PACKAGE_STORAGE_ROOT`); a package
   installed later must reach every node.
3. **Run the wizard there** and choose Service or Worker. It asks only for the node name and the main
   node's database. It creates no tables, and it leaves the cache, the admin account and email as they
   are. A database without an AppEndO installation is refused.
4. **After a Service node:** add it to the reverse proxy (below).
5. **After a Worker node:** the main node still holds the jobs. To move them, start the main node with
   `APPENDO_NODE_CAPABILITIES=service,platform` (Full) or `service,administration` (Production). The
   worker takes over within seconds. Without this step the worker only waits, as a spare.

## Environment variables

| Variable | Example | Purpose |
|----------|---------|---------|
| `APPENDO_NODE_NAME` | `service-1` | Human-readable node id (health/readiness payloads) |
| `APPENDO_NODE_CAPABILITIES` | `service` | Comma-separated: `service`, `platform`, `administration`, `worker` |
| `APPENDO_ALLOW_UNSIGNED_PACKAGES` | `1` | Lets a node without building tools install packages that are not from the signed catalog. Leave it out in production |

The first two override `runtime.nodeName` and `runtime.capabilities` in `settings.json`. All three are
read when the process starts. The panel shows the capabilities but cannot change them. An unknown
capability stops the start with a message; it never falls back to a full node.

## Node types

| Type | Capabilities | What it has |
|------|--------------|-------------|
| Full | `service,platform,worker` | Everything |
| Production | `service,administration,worker` | Everything except the building tools |
| Service | `service` | Published apps for their users, the assistant included |
| Worker | `worker` | The job queue and the scheduler |

What a node lacks is left out, not only hidden, whatever the user's role:

- Its API routes are removed when the server starts and answer 404. The route map is
  `src/shared/nodeFeatureRoutes.ts`.
- Its assistant tools are not registered, and chat operations on its routes are not offered.
- Its pages leave the menus. A direct address says the page is not on this server.

A node without the building tools (Production, Service, Worker) also closes the other ways code could
come in from the panel:

- Packages install only from the signed package catalog, from the market or as an uploaded file. To
  allow others, set `APPENDO_ALLOW_UNSIGNED_PACKAGES=1` on the server and restart. Install scripts that
  run on the server are not limited.
- The file manager does not open the project folder, nor the `workspace/` folders that hold functions,
  pages and definitions.
- Local MCP commands (stdio) do not run. HTTP MCP servers do.

### Examples

**Dedicated service node (horizontal scale):**

```bash
APPENDO_NODE_NAME=service-1
APPENDO_NODE_CAPABILITIES=service
```

**Production node (no building tools):**

```bash
APPENDO_NODE_NAME=prod-1
APPENDO_NODE_CAPABILITIES=service,administration,worker
```

**Platform admin node:**

```bash
APPENDO_NODE_NAME=platform-1
APPENDO_NODE_CAPABILITIES=platform
```

**Background jobs node:**

```bash
APPENDO_NODE_NAME=worker-1
APPENDO_NODE_CAPABILITIES=worker
```

Use the same database connection settings on every node. Point optional Redis cache to the same instance when `cache.driver=redis`.

## Health and readiness

| Endpoint | Role |
|----------|------|
| `GET /api/health` | Liveness — process is up; returns `nodeName` and `capabilities` |
| `GET /api/ready` | Readiness — DB + per-capability checks; `503` when not ready |

Readiness response (ready):

```json
{
  "status": "ready",
  "nodeName": "service-1",
  "capabilities": ["service"],
  "checks": {
    "database": "ready",
    "redis": "skipped",
    "workerQueue": "skipped"
  },
  "capabilityReadiness": {
    "service": "ready"
  }
}
```

- **database** — `SELECT 1`
- **redis** — `skipped` unless `cache.driver=redis`; then ping shared Redis
- **workerQueue** — `base_jobs` reachable; only when `worker` capability is active
- **capabilityReadiness** — one entry per active capability on this node

Configure your proxy or orchestrator to use `/api/ready` for upstream health checks and `/api/health` for simple liveness.

## Reverse proxy (service nodes)

AppEndO does not ship an internal load balancer. Terminate TLS and balance traffic to service nodes with nginx, HAProxy, Caddy, or a cloud load balancer.

### nginx example

```nginx
upstream appendo_service {
    least_conn;
    server 10.0.0.11:3000 max_fails=2 fail_timeout=10s;
    server 10.0.0.12:3000 max_fails=2 fail_timeout=10s;
}

server {
    listen 443 ssl http2;
    server_name apps.example.com;

    location / {
        proxy_pass http://appendo_service;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # WebSockets of installed packages; needs the map in docs/standards/api-exposure.md
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $appendo_connection;
    }

    location /api/ready {
        proxy_pass http://appendo_service;
        proxy_connect_timeout 2s;
        proxy_read_timeout 5s;
    }
}
```

Run platform and worker on separate hosts (or internal networks). Route public user traffic only to `service` nodes. Admin/studio traffic goes to the single `platform` node.

## Rolling updates (manual)

For multi-node app upgrades without in-product orchestration:

1. Drain one service node (remove from proxy upstream).
2. Wait until in-flight requests finish; confirm `/api/ready` is unreachable from the LB.
3. Upgrade and restart that node; verify `/api/ready` returns `ready`.
4. Re-add to upstream; repeat for remaining service nodes.
5. Upgrade `platform` and `worker` nodes during a maintenance window (singleton — brief downtime unless you accept admin/job pause).

Automated rolling is planned under [p-43 platform updates](https://github.com/mirshahreza/AppEndO/issues/327).

## Out of scope

- Several nodes running jobs at the same time
- Distributed job queue inside AppEndO
- Built-in load balancer
- Cross-node rate limiting (optional future: shared Redis for rate limits — not job coordination)

---

*See also: [system-extensions.md](./system-extensions.md) · [p-43 platform updates](https://github.com/mirshahreza/AppEndO/issues/327) (rolling update — planned)*
