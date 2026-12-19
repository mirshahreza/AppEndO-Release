# Deprecated documentation index

Map of **superseded** or **merged** documents to their canonical replacements. Do not delete historical files without updating this index and [DOC-0-inventory.md](../DOC-0-inventory.md).

| Legacy path | Action | Canonical replacement | Notes |
| --- | --- | --- | --- |
| `document.md` (root) | merge | [product/overview.md](../product/overview.md) | Legacy product essay; absorb remaining depth into product/developer split |
| `DEVELOPER_GUIDE_FA.md` (if present) | deprecate | [developer/getting-started.md](../developer/getting-started.md) + shards | Add header pointing here when touched |
| `docs/analysis/*-fa.md` | deprecate | `docs/archive/` | Historical analysis only |
| `plans/core/next/p-44-platform-documentation.md` | removed | [issue 328](https://github.com/mirshahreza/AppEndO/issues/328) body + this doc tree | `plans/` folder removed |
| `p-44-platform-documentation.md` (links in standards) | pointer | `docs/product/`, `docs/how-to/`, `docs/developer/`, `docs/compare/` | e.g. ai-mcp.md deferred how-tos |

## Still valid but secondary

| Path | Prefer |
| --- | --- |
| [appendo-features.md](../appendo-features.md) (FA) | [product/feature-list.md](../product/feature-list.md) (EN product table) |
| [appendo-architecture.md](../appendo-architecture.md) (FA) | [developer/architecture-overview.md](../developer/architecture-overview.md) + [appendo-architecture.md](../appendo-architecture.md) |
| Root README long compare table | [compare/competitive-landscape.md](../compare/competitive-landscape.md) |

## Archive policy

Files under `docs/archive/` are `.cursorignore` by default—explicit `@` to load. Do not use archive as onboarding path.

## Reporting deprecated links

Fix forward in the PR that introduces replacement. Search repo for old paths when deprecating:

```bash
rg "document\\.md|DEVELOPER_GUIDE_FA|p-44-platform-documentation"
```

## Related

- [doc-maintenance.md](./doc-maintenance.md)
- [DOC-0-inventory.md](../DOC-0-inventory.md)