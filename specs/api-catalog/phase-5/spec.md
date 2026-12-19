# API Catalog for EndO — Phase 5 (external connections)

## Metadata

| Field | Value |
| --- | --- |
| **Status** | `Approved` (operator: proceed with #321) |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) (items 07.1–07.11, merged from closed #402) |
| **Builds on** | Phase 1–3, existing `src/server/services/http-connections/` + Core Credential Vault |

## Goal

Let each user connect OAuth or API-key accounts to **catalogs** (starting with admin-defined HTTP/OpenAPI families), call operations through the outbound proxy with SSRF guards, and manage connections on a **My connections** page (Base Components).

## In scope (07.x checklist)

1. **07.1** Control-plane DDL: `base_api_connections` (metadata only; secrets in vault).
2. **07.2** Admin CRUD for connection families (`oauth2_auth_code`, `api_key`).
3. **07.3** User OAuth (at least one test provider: GitHub or Google).
4. **07.4** User API key: manual entry, test, disconnect with confirm.
5. **07.5** Proxy: run operation with correct auth headers; denied scope → 403.
6. **07.6** Token refresh before expiry.
7. **07.7** **My connections** Settings/workspace page.
8. **07.8** No secrets in GET responses; audit log for connect/disconnect/call.
9. **07.9** SSRF: block private IPs; only catalog-allowed URLs.
10. **07.10** Integration tests for connections + proxy.
11. **07.11** Outbound HTTP via Axios only (existing executor).

## Out of scope

- External catalogs shipped as marketplace packages (Phase 6).
- Replacing the admin **HTTP Connections** file index in one step (migrate or bridge in 07.1 design).

## Open decisions

- Bridge vs migrate existing `httpConnectionStore` JSON index to `base_api_connections`.
- First OAuth provider(s) for Iran-accessible dev/test.