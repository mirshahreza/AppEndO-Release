# Package Studio (user guide)

**Package Studio** is the studio experience for composing, inspecting, and exporting **installable ZIP packages**—extensions, themes, and vertical apps—without leaving the platform. It aligns with artifact kinds documented in [../architecture/artifacts.md](../architecture/artifacts.md).

## Goals

- Turn studio-mounted assets (pages, functions, themes, manifests) into a **versioned package**
- Preview **conflicts** before another node installs the ZIP
- Support **vertical app** delivery (portal + studio pages + data bindings)

## Artifact kinds you will see

| Kind | Typical contents |
| --- | --- |
| Extension package | APIs, page modules, optional widgets |
| Theme package | Design tokens, shell overrides |
| Vertical app | Portal entry, navigations, domain pages, install hooks |
| Culture / identity / MCP | Configuration packs consumed at install |

Manifest fields and validation rules are strict: invalid ZIPs fail install with actionable errors.

## Typical administrator flow

1. Open **Packages** → **Package Studio** or builder entry ([open-package-studio](../how-to/plugins/open-package-studio.md)).
2. Choose **create** path: extension, vertical app, or export from existing mount ([create-vertical-app-package](../how-to/plugins/create-vertical-app-package.md), [create-extension-package](../how-to/plugins/create-extension-package.md)).
3. Select included **pages**, **Server Functions**, **themes**, and metadata.
4. Run **conflict preview** if promoting to production node.
5. **Build / export ZIP** and store in your artifact registry.
6. On target node: [upload-install-plugin](../how-to/plugins/upload-install-plugin.md).

## Vertical apps vs extensions

| Vertical app | Extension |
| --- | --- |
| Own portal prefix and product identity | Augments existing studio or portal |
| May ship SQL/Sequelize assets via package pipeline | Often smaller surface |
| Example: private-vertical | Example: widget/API sample |

Products must not navigate end users to `/studio`; portal-relative `~/` routes are required per package UI standards.

## Versioning and pins

Published **page modules** use pinned loader versions (`@vN`). After changing designer output, publish **v(N+1)** and bump pins in the package manifest. Otherwise portals keep serving the old module.

## Libraries and npm dependencies

Some packages add **Libraries** entries (protocol clients, UI libs). Installing or uninstalling may require a **server restart** so the client bundle picks up changes

## Related

- [plugins-user.md](./plugins-user.md) — install/enable/disable
- [../developer/plugins-dev.md](../developer/plugins-dev.md) — manifest contract
- Compare: [../compare/positioning-one-pager.md](../compare/positioning-one-pager.md)