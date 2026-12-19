# Settings and security (user guide)

**Settings** centralize platform configuration: authentication, email, cache, logging, PWA, Server Functions defaults, AI/MCP, profile field definitions, and more. Sections appear based on your **role**; missing sections mean insufficient access—contact an administrator.

## Settings model

- Changes are typically **scoped** and saved explicitly ([save-settings-changes](../how-to/settings/save-settings-changes.md)).
- Secrets use the **credential vault** where supported; master key `APPENDO_CREDENTIAL_MASTER_KEY` at runtime (see root README **Secrets at rest**).
- Some changes require **restart** or cache flush to take full effect.

## Auth and security (high level)

| Topic | Administrator actions |
| --- | --- |
| Registration / verify email | Toggle and templates in auth settings |
| Lockout / password policy | Auth & security section |
| Session lifetime | Auth settings + user self-revoke |
| OAuth/OIDC | Install identity provider **packages** + settings |
| SMTP | Email section for reset and notifications |

HowTo: [configure-auth-security-settings](../how-to/settings/configure-auth-security-settings.md).

JWTs are stored in **HttpOnly cookies** only—no `localStorage` tokens in platform auth flows.

## Cache and performance

Configure memory vs Redis, namespaces, and flush tools from **Cache** operations and related settings modals ([configure-cache-settings-section](../how-to/settings/configure-cache-settings-section.md), [how-to/cache/](../how-to/README.md)).

## Logging

Set log levels and destinations where exposed ([configure-logging-settings](../how-to/settings/configure-logging-settings.md)). Application logs are viewed in **Logs** pages, not only in server files.

## AI and MCP security

- Restrict which roles can use **Agent** mode in production.
- Configure **MCP HTTP allowlist**, inbound host, and web search credentials deliberately.
- Review remote MCP servers as you would any third-party integration.

HowTos under [how-to/settings/](../how-to/README.md) (`configure-mcp-*`, AI provider/model CRUD).

## Profile and attribute definitions

**User** and **role attribute definitions** extend directory schemas. CRUD procedures are in settings HowTos; avoid deleting attributes in use.

## PWA

Progressive Web App settings control installability and icons ([configure-pwa-settings](../how-to/settings/configure-pwa-settings.md)).

## Hardening checklist (production)

1. Change default admin credentials; disable unused registration.
2. Set credential master key and rotate per runbook (root README).
3. TLS terminate at reverse proxy; restrict studio to admin networks if required.
4. Least-privilege roles; review function access quarterly.
5. Backup control-plane DB and package storage.
6. Run health/readiness checks (`/api/health`, `/api/ready`) in your monitor.

Multi-node: [../architecture/multi-node-deployment.md](../architecture/multi-node-deployment.md).

## Related

- [users-and-roles.md](./users-and-roles.md)
- [faq-user.md](./faq-user.md)
- Developer deployment secrets: [../developer/deployment.md](../developer/deployment.md)