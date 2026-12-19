# API Catalog — Phase 5 (external connections) Tasks

| PR | [#558](https://github.com/mirshahreza/AppEndO/pull/558) |
| --- | --- |

- [x] **07.1a** `base_api_connections` Sequelize model + vault helper + repository (metadata only)
- [x] **07.1b** Baseline regeneration after table ships
- [x] **07.2** Admin connection families CRUD
- [x] **07.3** User OAuth end-to-end (generic OAuth family + PKCE; provider-specific E2E optional)
- [x] **07.4** User API key connect + disconnect API (`/api/api-catalog/user/connections/...`)
- [x] **07.5** Outbound proxy (`POST /api/api-catalog/user/proxy/call`) with auth inject + scope 403
- [x] **07.6** OAuth refresh before expiry (5 min skew)
- [x] **07.9** SSRF base-URL allowlist + `validateMcpRemoteUrl`
- [x] **07.7** My connections Settings/workspace UI
- [x] **07.8** Audit connect/disconnect/call (beyond existing call log)
- [x] **07.10** Integration tests (proxy + connections)
- [x] **07.11** Outbound HTTP via shared workshop executor (`executeHttpCall`)