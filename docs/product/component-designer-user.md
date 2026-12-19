# Component Designer (user guide)

The **Component Designer** is the visual tool for composing **page modules** used in studio and portals: layouts, grids, forms, toolbars, and bindings to data and Server Functions. Output is stored as designer artifacts and published as versioned **page modules**.

## When to use it

| Use Component Designer | Use CRUD Set / Base Components samples |
| --- | --- |
| Custom portal pages and package UI | Standard admin CRUD with minimal design |
| Marketing or workflow-specific layouts | Copy-from-catalog parity |

All controls must come from **Base Components** (`/studio/base-components` catalog)—no ad-hoc raw HTML form widgets in production pages.

## Core workflow

1. Open **Component Designer** from the development section of the sidebar.
2. Create or open a **page module** (draft).
3. Arrange layout regions, insert components from the toolbox, set props and translation keys.
4. Bind data sources (Data API, queries, or props from parent routes).
5. **Preview** in target culture/viewport when available.
6. **Publish** a new version (`vN`) and ensure consuming routes/packages **pin** the new version.

HowTos: [how-to/component-designer/](../how-to/README.md).

## Draft vs published

- **Draft** — Safe experimentation; not served to end users.
- **Published** — Immutable version for runtime loader; bump pin to switch traffic.

Rollback = pin previous `v(N-1)` in the package or navigation binding.

## Translation keys

Visible text uses **translation keys** only (`culture.t(key)`), with en/fa/ar overlays in culture packs—not hardcoded strings. Missing keys show as key names in dev; fix before production.

## Access and portals

Designer is a **studio** tool. End-user portals render **published modules** only. Package products link with portal-relative paths, never deep links into `/studio`.

## AI assistance

Designer-local AI and Agent mode can propose layout changes through managed apply flows. Review diffs before publish; same rules as [ai-assistant-user.md](./ai-assistant-user.md).

## Related

- [../standards/component-designer.md](../standards/component-designer.md) — identity and storage
- [../standards/package-ui.md](../standards/package-ui.md) — product delivery rules
- Developers: component storage and export in standards shards; [../developer/coding-standards.md](../developer/coding-standards.md)