# API Catalog for EndO — Phase 6 (external catalogs as packages)

## Metadata

| Field | Value |
| --- | --- |
| **Status** | `Done` (MVP #572) |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) (epic closed); follow-up [#581](https://github.com/mirshahreza/AppEndO/issues/581), [#582](https://github.com/mirshahreza/AppEndO/issues/582) |
| **Builds on** | Phase 1–5, package install/registry, `base_api_catalogs` |

## Goal

Ship **third-party API catalogs** as installable Studio packages (marketplace), with optional **idempotency keys** and **usage quotas**, so orgs can add connector catalogs without core code changes.

## In scope (candidate — refine on approval)

1. Package manifest capability for catalog operations (OpenAPI/MCP-derived operations registered on install).
2. Catalog row lifecycle: create/update/disable on package install, uninstall, enable, disable (extends Phase 3/4 cache invalidation).
3. Visibility rules: package-gated catalogs (same pattern as `vertical-product` / `vertical-product-alt`).
4. **MVP shipped:** manifest `capabilities.api_catalog` + JSON sidecar + install/uninstall lifecycle + package-gated registry ops.
5. Idempotency keys and quotas — shipped in #582: [`limits.md`](limits.md).

## Out of scope (this phase)

- Provider self-service portal and verified marketplace listing (epic #321 later).
- Replacing legacy `httpConnectionStore` JSON index (Phase 5 open decision; bridge may land here or separately).
- New EndO chat surface (EndO only).

## Open decisions

- ~~Idempotency storage~~ — control-plane table `base_api_idempotency_keys` (#582, `limits.md`).
- ~~Quota enforcement point~~ — both executor and proxy (#582, `limits.md`).
- Whether Phase 6 includes **OpenAPI import → operations** in-package or only pre-built operation manifests.
- Migration path from admin **HTTP Connections** file index to `base_api_connection_families`.

## Acceptance (draft)

- [ ] Installing a reference connector package adds a catalog visible only when the package is installed.
- [ ] Uninstall/remove disables operations and invalidates registry caches.
- [x] Documented quota/idempotency behavior with at least one integration test each (#582, `limits.md`).