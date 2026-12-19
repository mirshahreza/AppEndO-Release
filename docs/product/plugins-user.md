# Plugins and packages (user guide)

In AppEndO, **plugins** and **packages** are portable **ZIP artifacts** that extend the platform: themes, API bundles, pages, culture packs, identity providers, MCP packs, and **vertical applications** (e.g. domain-specific suites).

The studio **Packages** hub is the primary install, enable, disable, export, and build surface.

## Package types (conceptual)

| Kind | What it adds |
| --- | --- |
| **Extension** | Slots: APIs, pages, widgets, libraries |
| **Theme** | Visual tokens and shell styling |
| **Culture pack** | Locale, calendar, direction, translations overlay |
| **Identity provider** | OAuth/OIDC/SAML configuration pack |
| **Vertical app** | Portal routes, data models, and studio pages as a product |
| **System extension** | Platform-level capabilities (e.g. built-in MCP packs) |

Artifact contract: [../architecture/artifacts.md](../architecture/artifacts.md). Deeper **Package Studio** flows: [package-studio-user.md](./package-studio-user.md).

## Install lifecycle

1. **Upload / install ZIP** — Validates manifest and dependencies.
2. **Enable** — Activates routes, navigations, and registrations.
3. **Configure** — Package-specific settings (if any).
4. **Disable** — Stops exposure without removing files (useful for rollback).
5. **Delete / uninstall** — Removes registration; may leave workspace artifacts per package policy.

HowTos: [upload-install-plugin](../how-to/plugins/upload-install-plugin.md), [enable-plugin](../how-to/plugins/enable-plugin.md), [disable-plugin](../how-to/plugins/disable-plugin.md).

## Conflict and preview

Before applying a large package, use **preview** and deployment proposal UIs when offered ([preview-package-before-install](../how-to/plugins/preview-package-before-install.md), [review-plugin-deployment-proposal](../how-to/plugins/review-plugin-deployment-proposal.md)).

## Export and transfer

Administrators can **export** mounted functions, themes, or vertical apps to ZIP for another node ([export-functions-to-package](../how-to/plugins/export-functions-to-package.md), [platform transfer](../how-to/platform-transfer/) via operations docs).

## Slots vs core

**Core** ships the studio toolchain. **Packages** add business or optional infrastructure. Do not expect ERP modules in core—install vertical apps instead.

## Governance

- Restrict package install to trusted roles.
- Review ZIP source (internal build vs marketplace when available).
- After install, re-run smoke tests on portals and critical APIs.
- Restart dev server after library-changing packages.

## Related

- [package-studio-user.md](./package-studio-user.md)
- [component-designer-user.md](./component-designer-user.md) — pages inside packages
- Developer authoring: [../developer/plugins-dev.md](../developer/plugins-dev.md)