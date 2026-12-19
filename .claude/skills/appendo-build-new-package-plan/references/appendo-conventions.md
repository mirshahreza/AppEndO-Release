# AppEndO package-plan conventions (condensed)

Distilled from a former shipped package plan (deleted after ship),
`docs/standards/data-model.md`, `docs/standards/greenfield.md`, and `docs/standards/data-studio.md`.
Read this file instead of re-deriving these rules from scratch each run. Use `section-skeleton.md` for prose style and section depth.

Every generated plan MUST carry these rules forward, adapted to the new domain. Do not soften
or omit them — they are what makes a plan "AppEndO-shaped" instead of a generic CRUD spec.

## 1. What "Package" means here

**Package** = a domain scope tracked as a GitHub issue labelled `area:package` (ideas: `type:idea`; plans: `type:epic`), built with
Studio's own tools (Data Studio, Base Info, Sequelize services, Platform Pages/Nav) — **not**
"install a zip from Package Manager." The build must look like a developer built the domain
by hand with Studio tooling, not like a plugin/engine installed itself.

Forbidden as an implementation path for any package plan:
- Package Manager zip install as the delivery mechanism for this plan's scope.
- `db.query` / raw SQL in sandbox handlers for domain reads/writes.
- A permanent core module under `src/core/packages/<slug>/`.
- Seeding the package's tables/Base Info/API/UI inside `controlPlaneSeed` or app bootstrap.
- Treating the package as an always-on core platform capability.

## 2. Data access — Sequelize only

- Source of truth for the schema: Edge models in Data Studio (`runtime/edge-models`).
- All reads/writes go through Sequelize on those Edge models (import/sync + associations) —
  never `db.query` or another raw-SQL path.
- Domain logic (publish/approve/snapshot/normalize-relations/whatever the domain's verbs are)
  lives in a service layer on top of the Sequelize models, not inside `db.query` handlers.

## 3. Out of initial app bootstrap — always

A new package has **zero** presence in a fresh app until its plan is explicitly implemented:
no domain tables, no Edge models, no Base Info root, no API, no UI, no bootstrap seed.
State this explicitly in every generated plan, mirroring the reference plan's "خارج از ساخت اولیهٔ اپلیکیشن" section.

## 4. developer-built test (apply to every schema/API/UI decision)

*"If an ordinary backend/frontend engineer wrote this domain from scratch, would they write
exactly this?"* — reject anything that reads as a plugin engine, EAV/meta table, generic
"attributes jsonb", shortcode runtime, or magic per-type form. One record shape per domain
concept; type/kind differences are a labeled field, not a schema fork.

## 5. Naming

| Thing | Rule |
|---|---|
| Domain tables | `<prefix>_<noun>`, e.g. `crm_leads`, `crm_deals` — **no** `base_` prefix (that prefix is reserved for platform control-plane tables per `data-model.md`) |
| Control-plane core tables | `base_` prefix only — not relevant unless the plan touches core, which it normally should not |
| FK to a Base Info LOV item | `<field>_code` (`status_code`, `content_type_code`) |
| FK to a normal domain/platform table | `<field>_id` (`content_id`, `created_by`) |
| Audit fields | `created_by`, `created_at`, `updated_by`, `updated_at`; `_by` is a nullable FK to `base_users(id)` |
| Human remarks column | `note` (reserve `description` for product copy / manifest metadata) |
| Latin slug fields | `/^[a-z0-9._-]+$/` (`LATIN_SLUG_RE`), validated at the boundary |
| Reusable DB helper routines | `zz_` prefix |

## 6. Base Info tree — hard shape

One **root** per package (title = package name, seeded only when the package plan is
implemented — never in bootstrap). Every `*_code` field the domain needs gets exactly one
**category** directly under that root; selectable values are that category's direct children
(items). Never create a second root for the same package, and never create a bare/root-level
LOV unaffiliated with a category.

```
Base Info
└── <PACKAGE>                      ← one root, seeded at implementation time
    ├── <Category A>               ← <field_a>_code
    │   └── item, item, …
    └── <Category B>               ← <field_b>_code
        └── item, item, …
```

If a later phase adds a new `*_code` field, add a new category under the existing root —
never a new root.

Base Info item conventions: English titles, Latin `shortName`, `ui_html` like
`<i data-lucide="…"></i>`. UI options calls use `root=<category id>`, not the package root,
except for tree-browsing UIs.

## 7. Edge model associations — canonical wiring

- One Edge model per physical table (`objectName`); never keep two Edge models pointing at
  the same table.
- A physical FK alone is **not enough** for Data Studio / Data API to see or include a
  relation — every `*_code` and `*_id` FK that matters to the domain must be explicitly wired
  as a `belongsTo` (or the appropriate kind) association on the Edge model, with an explicit
  `as`.
- `as` naming: domain plural nouns for `hasMany` (`revisions`, `assets`), stem-without-`_code`
  for Base Info LOVs (`content_type_code` → `content_type`), camelCase role name for `_by`
  audit FKs (`createdBy`, `statusUpdatedBy`).
- Self-referencing many-to-many "related X" relationships get **exactly one**
  `belongsToMany` through the junction table — never two reversed `belongsToMany`/`hasMany`
  pairs for the same relationship. Normalize the junction's two FK columns on write
  (e.g. `id_a < id_b`) and put a `UNIQUE` on the pair.
- Kind is always one of exactly four: Belongs to · Has one · Has many · Belongs to many —
  never represent a relation as a raw column-mapping.
- Do not rely on "suggest from physical FK" in the UI as a substitute for explicit wiring.

## 8. Data Studio / studio-meta contract (Phase 1 deliverable)

Storage boundary:

| Layer | Where | What |
|---|---|---|
| EdgeModel | `runtime/edge-models` | columns, PK, `associations`, `labels.title/icon/color` |
| studio-meta | `runtime/edge-model-studio-meta` | `tags`, `columnMeta[]`, `associationMeta[]`, `extensions` |
| extensions | inside studio-meta | `story` (Markdown), `columnGroupOrder`, `columnGroupPresentation` |

Seeding rules:

1. **Sparse** — do not persist default widget/`searchRole: none`/untouched label/empty note.
2. **No ungrouped columns** — every meaningful column belongs to a named group.
3. `*_code` columns get their form widget set on the **association** (`belongsTo`), not as a
   static `select` on the raw column.
4. Any `targetFilter` pointing at a Base Info category must use that category's **resolved
   id** from the seed step — never a hardcoded guess.
5. `story` is English Markdown domain narrative (Purpose / Lifecycle / Rules), not
   column-by-column trivia.
6. Rolling back an Edge model must also delete its studio-meta row.

## 9. Phase model (default shape for a domain package)

Strict build order **data → server → UI**; strict rollback order **UI → server → data**
(always undo the layer that depends on what came before it, first).

- **Phase 1 — Database & information**: tables + associations (per §7) + Base Info tree
  (per §6) + studio-meta (per §8), all through Data Studio. Nothing outside this is touched.
- **Phase 2 — Server API (Sequelize)**: CRUD + domain verbs on Sequelize models from Phase 1.
  No `db.query`, no Package API sandbox.
- **Phase 3 — Studio UI**: list + editor (or the domain-appropriate shape) with standard
  primitives, registered as Platform Pages/Navigation like ordinary developer work — not a
  core feature, not a zip install. Must follow [`docs/standards/package-ui.md`](../../../docs/standards/package-ui.md):
  sub-phases, Users/Data-Studio living references, Designer scaffold modeled on
  `scripts/crm-phase3/`, contract tests + live-verify. Auto-CRUD is rejected.

Each phase's rollback removes only that phase's implementation output, never the plan
document itself (the plan stays the source of truth for "what to rebuild"). Note this
explicitly in the generated plan's closing section, mirroring the reference plan's "چرخهٔ اصلاح پلن" section.

## 10. API shape (when the plan includes a headless/API surface)

Follow `docs/standards/data-studio.md`:
- REST semantics — method = operation, path = resource; no verb segments.
- Read by PK: `GET /api/{collection}/:{pk}`; writes: `POST /api/{collection}`,
  `PUT|PATCH|DELETE /api/{collection}/:{pk}`.
- Field projections via `?view=summary|detail|admin` or `?fields=`.
- Response envelope: `{ success: true, data, count?, meta?, source }`.
- Filter DSL: `filter[field][eq]=`, `filter[field][like]=`, `filter[field][in]=a,b`.

## 11. Greenfield

No dual-format parsers, no legacy fallbacks, no `@deprecated` shims to avoid updating call
sites, no runtime migration on read. Breaking changes inside a plan revision are fine — update
the contract and call sites in the same change. This applies to the plan-authoring process
too: if a plan is being revised, replace the old section outright rather than layering a
"legacy vs new" split inside the document.

## 12. Collection presentation — cards vs table

Choose from information density, never from CRUD habit:

- **Cards by default** when each record exposes only a title plus about 1–3 compact
  attributes/status values. This is the better shape for small vocabularies, lookup catalogs,
  and other sparse collections; specify card roles for title, fields/meta, and actions. An
  intentional desktop catalog uses the compact Data Studio pattern (`presentation="cards"` +
  `cardVariant="catalog"` / `DevelopmentCatalogCardGrid`), not the stacked list-style cards
  reserved for responsive row fallback.
- **Table/grid** when the operator benefits from comparing several aligned columns, scanning
  dense rows, sorting/filtering many fields, or viewing audit-heavy records.
- **Paginated dense lists** always include `GridPagingFooter` **sort field + sort direction**
  (same as Server Functions) — not toolbar-only sort. Vocab catalogs that omit paging are
  exempt. Contract: [`docs/standards/package-ui.md`](../../../docs/standards/package-ui.md) §P3.
- State the chosen presentation and reason in both `## UX ادمین` and Phase 3. Do not leave
  presentation implicit for generated pages.

## 13. Record editor composition

- Writable main: full-height white column, flat semantic `FormSection`s with two-column field pairs where useful, and a separate action footer/bar. Bordered cards are **not** form-section wrappers.
- Read-only inspector beside a nested editor: [`docs/standards/ui-inspector-rail.md`](../../../docs/standards/ui-inspector-rail.md) — gold sample Idea Foundry `IdeaFoundryViewRail.tsx` (`INSPECTOR_RAIL_*`, 370px default, ghost splitter, white cards, 1/3–2/3 KV grid). Do not plan Data Studio `FormSection`/`MetaField` rails for new package editors. Data Studio modeler inspector remains a **writable** exception.
- Values that select an editor/schema/workflow (type, locale, body format, etc.) belong in a
  pre-create dialog. Persist first, then deep-link to `{list}/edit/{id}`; do not use a fake
  `edit/new` record page when an id is needed.
- Item identity title lives in the content header. Do not duplicate it in the inspector. An **Edit identity** dialog may
  change only values the domain says remain mutable. A format/kind that determines the editor
  component is locked after create by default, and the editor renders the matching specialized
  control. A plan may document a narrow mutable-format exception only when every format shares
  one storage representation and switching does not silently convert data; the UX must state
  that the operator must review the reinterpreted value.
- Inspector rows: label `col-span-1`, value `col-span-2` start-aligned (not far-right). Empty = **None selected**. Frequently inspected related collections (comments, revisions, audit
  events) should be compact header buttons and list row actions, opening a record-filtered
  modal. When a count is useful, specify a real API-computed count and render it as a badge —
  never derive a fake count from the current page.
- Create/edit dialogs follow the shared admin anatomy (fixed header, white `p-[15px]` body,
  neutral footer, blur backdrop, icon-leading actions). After a successful modal edit, close
  before showing the success toast, then refresh every visible region backed by the same data
  source so inspectors cannot remain stale.

## 14. Base Info vocabulary pages — shared form, injected API

Manageable Base Info categories (LOVs under the package root) get **settings vocabulary pages** —
not a second copy of the Studio Base Info edit form.

| Do | Don't |
|----|-------|
| Reuse the shared Base Info record form (`form.base-info-record` designer bridge → `BaseInfoFormFields`) | Hand-build the same fields in designer scaffold nodes per package |
| Inject list/create/update/delete/move via `DataSourceDefinition.operations` on the vocab data source | Hardcode fetch paths inside package React features |
| Catalog cards for sparse vocabs (`cardVariant="catalog"`) | Default every LOV page to a dense table without justification |

Full contract: [`docs/standards/package-base-info-vocab.md`](../../../docs/standards/package-base-info-vocab.md).
Planner checklist: [`references/base-info-vocab-ui.md`](./base-info-vocab-ui.md) in this skill.

Reference: the vocab page builders in `scripts/crm-phase3/crmDesignerScaffold.ts`.

## 15. Package UI Phase 3 gate

Full executable UI contract (list shell, toolbar, cards vs table, deep editor main/rail,
acceptance checklist, sub-phases, scaffold, live-verify):
[`docs/standards/package-ui.md`](../../../docs/standards/package-ui.md).

Planner checklist: [`references/package-ui-gate.md`](./package-ui-gate.md).

## 16. Output document conventions

- Wrap the whole document body in `<div dir="rtl" lang="fa">…</div>`.
- Prose is Persian; identifiers, code, table/column names, `as` aliases, and UI copy stay in
  English/Latin (this mirrors every existing `p-packages-*.md`).
- Header metadata block, entry-command snippet, hard-rule callouts, and closing summary follow
  the exact shape documented in `section-skeleton.md`.

## 17. Platform identity for persons (customers · contacts · members)

Any package whose domain includes **people or organizations that may authenticate** must follow
[`docs/standards/identity-profile.md`](../../../docs/standards/identity-profile.md) — not a
parallel contact/party/account table with duplicated name/email/phone.

| Layer | Owner | Package may |
|-------|-------|-------------|
| Auth | `base_users` | Assign roles (e.g. `CUSTOMER`) at create |
| Identity profile | `base_user_profiles` | Read/project fields; never fork `person_type` LOV |
| Domain extension | e.g. `crm_customers` | 1:1 `user_id`; CRM-only fields (`lifecycle_stage_code`, `owner_id`, …) |
| Individual → company link | `organization_user_id` on profile (platform) | Document usage; do not invent `organization_id` on package identity tables |

**Hard rules for generated plans:**

1. **Create:** two actions — Add Individual / Add Company (Users page pattern); `person_type_code` locked after create.
2. **No `party_kind` / `person_kind` in package Base Info** when platform `person_type_code` (`100.2.1` / `100.2.2`) applies.
3. **FK to customer:** `customer_user_id` → `base_users.id` (or extension `user_id`), not `party_id` → package contact row.
4. **Nav:** domain list page (e.g. Customers) joins user + profile + extension — not a second Users clone without justification.
5. **Conditional fields:** reference `src/shared/profile/personType.ts` — one profile shape, visibility by type.

Planner deep-dive: [`references/platform-identity-persons.md`](./platform-identity-persons.md).

CRM v1 `crm_parties` was rolled back for violating this — CRM v2 is the reference repair.
