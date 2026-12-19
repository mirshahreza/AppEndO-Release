# Data sources

**Data sources** are registered connections to databases (and supported connectors) that AppEndO uses for **application data**—distinct from the **control-plane** database that stores users, settings, and registry metadata.

## Why register sources

- **Data Studio** introspects schemas and builds models and Data API routes.
- **Server Functions** and Auto-CRUD target edge data through `EdgeDbRouter`.
- **SQL Console** and workbooks run queries against connected engines (subject to access).

Administrators typically register at least one **edge** source that holds business tables, while the install wizard configures the **default** control-plane connection.

## Supported engines (typical)

| Engine | Common role |
| --- | --- |
| SQL Server | Control plane (recommended) and/or edge |
| PostgreSQL | Control plane or edge |
| MySQL | Control plane or edge |
| SQLite | Development / small deployments |
| Others | Per current connector matrix in studio UI |

Connection strings and secrets should use the **credential vault** where the UI offers it; the control-plane default password may live in `settings.json` per install docs in the root README.

## Studio workflow

1. Open **Data sources** from the sidebar.
2. **Create** a source: name, engine, connection parameters, optional routing labels.
3. **Test connection** before saving (single source or **Test all**).
4. Use **Data Studio** to import or model tables on that source.

Procedures: [create-data-source](../how-to/data-sources/create-data-source.md), [test-data-source-connection](../how-to/data-sources/test-data-source-connection.md).

## Control plane vs edge (again)

| Store | Examples | Do not |
| --- | --- | --- |
| Control plane | `base_users`, settings, package registry | Put large transactional fact tables here without intent |
| Edge source | Orders, members, content tables | Assume backups cover control plane automatically |

Migrations: new **control-plane** tables use Sequelize per platform policy; edge schema may be managed by your DBA, package SQL, or Data Studio operations depending on workflow.

## Security

- Limit which roles can create/edit/delete sources.
- Use least-privilege DB accounts (read-only where possible for reporting).
- Network: allow DB firewalls only from AppEndO nodes documented in [multi-node-deployment](../architecture/multi-node-deployment.md).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Test fails | Host, port, TLS, firewall, credentials |
| Data Studio empty | Wrong source selected; schema permissions |
| API 403 | Function access + record policy on underlying entities |

## Related

- [server-functions-user.md](./server-functions-user.md) — APIs on modeled data
- [../developer/architecture-overview.md](../developer/architecture-overview.md) — `EdgeDbRouter`
- HowTos: [how-to/data-sources/](../how-to/README.md)