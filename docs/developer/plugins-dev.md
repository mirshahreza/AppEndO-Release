# Plugins and packages (developer guide)

Packages are **ZIP artifacts** with a validated **manifest**, optional **slots** (pages, APIs, themes, libraries), and install hooks. This guide is for authors; administrators use [../product/plugins-user.md](../product/plugins-user.md).

## Contract sources

- [artifacts.md](../architecture/artifacts.md) — ZIP layout and kinds
- [package-ui.md](../standards/package-ui.md) — UI delivery rules (no studio links in products)
- [data-model.md](../standards/data-model.md) — `base_*` and naming
- Package-specific READMEs under `docs/packages/`

## Manifest essentials

- Package id, version, compatibility floor
- Slot declarations (routes, navigations, server functions, themes)
- Dependencies on other packages or system extensions
- Culture / translation overlays when UI is included

Invalid manifests fail install with parse errors—fix forward, no runtime migration shims (greenfield).

## Authoring workflow

1. Scaffold from Package Studio or sample packages (widget, api, page, vertical app).
2. Implement features in `src/` **only if contributing to core**; package code lives in package tree per template.
3. Use **translation keys** for all visible strings ([ui-i18n.md](../standards/ui-i18n.md)).
4. Pin **page module versions** after designer publish (`loaderRef …@vN`).
5. Run package test suite if provided (`npm run` scripts in package docs).
6. Export ZIP and test install on clean node.

## Slots and bindings

**Package binding resolver** maps installed packages to route mounts ([package-binding-resolver.md](../architecture/package-binding-resolver.md)). Conflicts surface in preview UI—resolve before production.

## Vertical apps

Vertical apps ship portal routes (`~/…`), domain SQL/Sequelize assets via approved pipelines (see private-vertical skills/shards), and optional studio admin pages. Keep data in namespaced tables (`dbo.<product>_*`) per spec.

## System extensions vs packages

Culture packs, identity providers, and built-in MCP packs are **system extensions**—lighter registry path than full vertical apps. See [system-extensions.md](../architecture/system-extensions.md).

## Security

- No secrets in ZIP; use credential vault at install time
- Sanitize any user HTML in content packages
- Respect api-exposure defaults for shipped APIs

## Related

- [package-studio-user.md](../product/package-studio-user.md)
- [../developer/testing.md](./testing.md)
- private-vertical DB: [package-private-vertical-db.md](../standards/package-private-vertical-db.md)