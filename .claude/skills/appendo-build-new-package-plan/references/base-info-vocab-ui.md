# Base Info vocabulary UI — package planner reference

Condensed rule for `appendo-build-new-package-plan` runs. Full standard:
[`docs/standards/package-base-info-vocab.md`](../../../../docs/standards/package-base-info-vocab.md).

## One-line rule

**Package LOV/category pages reuse the shared Studio Base Info record form; API is injected via `DataSourceDefinition.operations` — never duplicate the edit form in scaffold or feature code.**

## When this applies

Any **manageable Base Info category** under the package root that operators edit from package settings (for example Statuses, Languages, Tags, Lead stages, …).

Does **not** replace:

- Studio **Base Info** tree page (`pageKey: base-info`) for the full hierarchy
- Domain record editors (content editor, CRM deal editor, …) — those follow [`section-skeleton.md`](./section-skeleton.md) §13 record-editor composition

## What to write in the generated plan

### §6 Base Info

For each category that gets an admin vocab page, add a note in the category subsection:

> **Admin UI:** catalog cards under `<package>/settings/<section>`; create/edit via shared Base Info record form (`form.base-info-record`); CRUD API scoped through `DataSourceDefinition` (list children of this category id).

### §10 UX admin

Per vocab collection, explicit bullets:

- Presentation: **catalog cards** (`cardVariant="catalog"`) — not a dense table unless many comparable columns justify it
- Create/Edit: **shared Base Info form** — no custom modal field list in the plan
- Parent: fixed category; read-only label in form
- Reorder: card drag → move endpoint when editable

### Phase 3 — Studio UI

Include a scaffold subsection, e.g.:

```markdown
### Vocabulary pages (Base Info categories)

- Builder: `build<Package>VocabularyPage({ pageName, title, categoryId, settingsSectionId })`
- Data source: `vocabItems` (or per-page id) with injectable `operations` pointing at Base Info API (or package-specific compatible API)
- Modal body: single `form.base-info-record` node — **forbidden:** hand-copied `BaseInfoFormModal` fields in designer nodes
- Reference implementation: `scripts/crm-phase3/crmDesignerScaffold.ts`
```

### §12 Platform alignment

Add bullet:

- Base Info vocabulary pages use shared record form + injected data source API ([`package-base-info-vocab.md`](../../../../docs/standards/package-base-info-vocab.md))

## Final self-check additions

- [ ] Every manageable Base Info category names **catalog + shared form** — no plan section describes a custom duplicate edit modal field list
- [ ] Phase 3 names the vocab scaffold builder and data source id
- [ ] API injection is on `DataSourceDefinition.operations`, not hardcoded in a package feature hook

## Gold reference

| Page | Builder | Data source |
|------|---------|-------------|
| Content Tags | `buildCmsVocabularyPage` | `vocabItems` → `/api/base-info` children of content-tags category |
| Statuses, Languages, Content Types | same pattern | same API, different `categoryId` |

Tests to mirror when adding a new package: the scaffold contract tests and save/restore form tests of the reference package.
