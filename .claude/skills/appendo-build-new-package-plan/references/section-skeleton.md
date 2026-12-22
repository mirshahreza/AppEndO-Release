# Section skeleton — the master template

This is the literal section-by-section shape a generated `p-packages-<slug>.md` must follow,
reverse-engineered from a former shipped package plan (now deleted after ship). Read `appendo-conventions.md`
first (the rules), then use this file as the checklist while drafting (the shape). Placeholders:
`<PACKAGE>` = display name (e.g. `CRM`), `<slug>` = kebab file slug (e.g. `crm`), `<prefix>` =
domain table prefix (e.g. `crm_`), `<N>` = backlog number.

## Which shape to use

Check the package's category in `p-packages-backlog.md` (`## ابزار Studio / مدیریتی`,
`## کامپوننت UI`, `## پنل · MCP`, `## ماژول عملیاتی`):

- **ماژول عملیاتی** (operational/business-domain module — CRM, Commerce, HR, Forum, Calendar,
  the reference package itself, …): use the **full shape below**, modeled on the reference plan. This is the default and the
  one to reach for when the request doesn't specify otherwise.
- **ابزار Studio / پنل · MCP** (an admin/dev tool like Database Manager, Shell/SSH, or the
  shipped DbEnricher): the domain-model-and-Base-Info-tree weight of the full shape is usually
  overkill. Keep Goals, Scope IN/OUT, architecture, API/UI, and a sub-phase checklist with a
  "کار بعدی" pointer — do not force a Base Info tree or content-style domain model onto a tool
  package that doesn't have one.
- **کامپوننت UI** (a single embeddable widget — Contact Form, Engagement): a lighter version of
  the full shape works; the Base Info tree and studio-meta sections may collapse to "none
  needed" if the component has no LOV fields — say so explicitly rather than omitting silently.

The rest of this file details the full (operational-module) shape.

---

## 1. Title + header metadata block

```markdown
<div dir="rtl" lang="fa">

# p-packages-<slug> — <PACKAGE>: <one-line essence tagline>

> **Package:** **<PACKAGE>** (#<N>) — [p-packages-backlog.md](p-packages-backlog.md)
> **مسیر اجرا:** اسکوپ دامنه در backlog پکیج‌ها (نه zip Package Manager) — کنترل: [p-00-packages-index.md](p-00-packages-index.md)
> **وضعیت:** ⬜ design only — پیاده‌سازی نشده
> **آخرین به‌روزرسانی:** <today's date, YYYY-MM-DD>
> **وابستگی:** <— یا لیست پیش‌نیازها از ستون «پیش‌نیاز» در backlog>
> **استانداردها:** `AGENTS.md` · [data-model.md](../../../docs/standards/data-model.md) · Greenfield · Data Studio / Sequelize
```

Follow with a short opening paragraph: what this package is, and the platform-first framing
line ("AppEndO **platform-first** است نه <PACKAGE>-first") stating what this scope
deliberately does NOT absorb (name the 2-4 biggest adjacent concerns it stays out of, from the
research-protocol ownership pass).

## 2. Hard-principle sections (verbatim structure, adapted wording)

Three short hard-rule sections, each pulling directly from `appendo-conventions.md`:

1. `### اصل سخت: <PACKAGE> بخشی از Core نیست — و Package Manager zip هم مسیر ساخت نیست`
   — the "کار / مسیر درست" table (rows: tables/associations/studio-meta → Data Studio; LOVs →
   Base Info; API/domain logic → Sequelize service; page/nav → Platform Pages; editor UI →
   Studio page) + a **ممنوع** bullet list (§1 of conventions).
2. `### دسترسی داده (سخت) — فقط Sequelize` (§2 of conventions, reworded for this domain's verbs).
3. `### خارج از ساخت اولیهٔ اپلیکیشن (سخت)` (§3 of conventions).

Then the entry-command snippet:

````markdown
```
#<epic issue> برو جلو
#<epic issue> فاز N بساز
#<epic issue> فاز N را رولبک کن
#<epic issue> از فاز N به بعد را رولبک کن
```
````

## 3. `## هدف اصلی`

One or two sentences stating the package's single job in verb form (for example: "نوشتن → نسخه‌بندی →
انتشار → بایگانی"). Then the ownership table from research-protocol.md Step 3:

```markdown
| دغدغه | مالک |
|--------|------|
| <adjacent concern> | <owner subsystem> |
```

## 4. `## اصل ساخت: developer-built (جداول · سرور · کلاینت)`

The developer-built test paragraph (§4 of conventions), then three subsections — `### جداول
(مدل داده)`, `### لایهٔ سرور`, `### لایهٔ کلاینت` — each a short bullet list of domain-specific
commitments (schema shape, service-layer rules, UI shape), followed by a mermaid `flowchart LR`
showing this package's tables as a subgraph and the adjacent-owner subsystems as a second
subgraph with arrows for the real relationships (mirror the reference plan's `pure` / `outside` diagram).

## 5. `## دردهای کلاسیک <PACKAGE> و تصمیم‌های ما`

Direct output of research-protocol.md Step 4 — one table, columns: `درد کلاسیک` | `علت` |
`تصمیم AppEndO <PACKAGE>`. Aim for the reference plan's density (8-15 rows) — thin this out only if the
domain genuinely doesn't support that many distinct classic pitfalls.

## 6. `## اطلاعات پایه (Base Info) — ریشهٔ <PACKAGE>`

Follow §6 of conventions exactly: the tree ASCII diagram, the five numbered rules paragraph
(verbatim pattern, package name substituted), then one `### دسته: <Category> → <field>_code`
subsection per Base Info category, each with its seed-items table:

```markdown
| # | Title | shortName | Lucide icon | نقش |
|---|--------|-----------|-------------|-----|
```

If the domain has a category that used to be a type and is now only a tag —
i.e., something that looked like it deserved its own table but is really just a label — call
that out with an explicit "these are not types" callout table.

For every category that operators manage from package settings, add one line: **admin UI =
catalog cards + shared Base Info record form; API via `DataSourceDefinition`** (see
`references/base-info-vocab-ui.md` — do not plan a custom duplicate edit modal).

**Person / organization identity (when the domain has customers, contacts, members, or login-capable people):**

Before drafting `## مدل دامنه`, read [`docs/standards/identity-profile.md`](../../../docs/standards/identity-profile.md) and [`references/platform-identity-persons.md`](./platform-identity-persons.md). The plan must:

- State that identity lives on `base_users` + `base_user_profiles`; package adds a 1:1 extension table only for domain-only fields.
- Use `person_type_code` from platform Base Info `100.2` — **no** package LOV for حقیقی/حقوقی.
- Document create UX: Add Individual / Add Company; lock type after create.
- FK pattern: `customer_user_id` → `base_users.id` (not `party_id` → shadow contact table).
- Link `identity-profile.md` in the header standards line.

## 7. `## مدل دامنه`

Structure, in order:

1. `### تصمیم` — numbered list of the tables that survived the Step-5 entity shortlist, one
   line each stating the table's one job (mirror the reference plan's five-line decision list). Explicitly
   name what does **not** exist as a table (e.g. "جدول X وجود ندارد") if research turned up an
   obvious over-normalization trap for this domain.
2. A mermaid `erDiagram` for the whole domain model.
3. Storage/lifecycle callouts specific to the domain if it has a "DB is source of
   truth, disk is disposable cache" decision to make (only include if relevant — most domains
   won't need this specific one).
4. Per table, in dependency order (root entity first): `### `<prefix>_<noun>` — <one-line
   role>`, each with:
   - Full column table: `# | Column | Native | Runtime | Null | نقش` — Native = real DB type
     reference (PostgreSQL-first, per package precedent), Runtime = Sequelize type.
   - A short "قواعد" bullet list of business rules/lifecycle for that table (state machine,
     what triggers a snapshot/history row, uniqueness constraints, soft-delete vs hard-delete
     stance — the reference defaults to "prefer archive").
5. `### Edge model associations — کاننیکال` — the full association catalog table (model | kind
   | target | through/FK | `as`), plus the naming-convention paragraph and the numbered
   "ممنوع هنگام wiring" list, both lifted from §7 of conventions and made table-specific.

## 8. `## Data Studio / studio-meta — قرارداد کامل مدلر (فاز ۱)`

Follow §8 of conventions structure exactly:
- Storage-boundary table + seed rules (can literally reuse the table from
  `appendo-conventions.md` §8, since it's platform-invariant).
- `### کاتالوگ قابلیت‌های مدلر` decision table (same left column as the reference plan's, right column
  filled in for this domain).
- `### هویت مدل‌ها (EdgeModel.labels + tags)` — one row per table: objectName, title, icon,
  color, tags.
- Per table: `### `<table>` — Story · گروه‌ها · ستون‌ها · ریلیشن‌ها` with a fenced
  ` ```markdown ` Story block (## Purpose / ## Lifecycle / ## Rules, English), a column-groups
  table, a `columnMeta` table (column | group | sort | formWidget | props/notes | searchRole |
  required | icon), and an `associationMeta` table (as | kind | displayLabel | icon |
  formWidget | attachedFields | targetFilter).
- Closing `### پذیرش بصری در Data Studio` numbered checklist.

This is the single most labor-intensive section — do not compress it below one full
Story+groups+columnMeta+associationMeta block per table. This is what makes the plan directly
executable by whoever runs Phase 1, not just descriptive prose.

## 9. `## خارج از اسکوپ (سخت)`

Bullet list — the cut list from research-protocol.md Step 3, plus any domain-specific v1 cuts
(heavy approval workflow deferred to Workflow Engine, auto-suggestion deferred, etc., mirroring
the reference plan's own v1-deferral bullets).

## 10. `## UX ادمین`

An ASCII box-diagram of the editor/main workspace layout (mirror the reference plan's publish-bar / main
column / sidebar layout convention if the domain has a similar single-record-editor shape;
adapt the layout if the domain is more list-and-detail or dashboard-shaped — say which shape
was chosen and why). Follow with a numbered "قواعد UX (اجباری)" list covering: list/filter
shape, any auto-derived-but-editable field (mirror a slug pattern if relevant), any
create-time-only-then-locked field (or a documented shared-storage mutable exception), any
"compact text + dialog" field group, inline multi-select widgets, related-record header/list
actions with real count badges, standard modal success flow (close → visible toast → refresh),
and the primary action bar. For every collection, state card vs table
explicitly: title + about 1–3 compact attributes/status values → cards at all viewports;
multiple comparable columns or dense cross-row scanning → table/grid. Do not default sparse
CRUD vocabularies/catalogs to a grid. When cards are the intentional desktop presentation,
specify the Data Studio catalog pattern (`AppTableGrid presentation="cards"
cardVariant="catalog"` / `DevelopmentCatalogCardGrid`), not the stacked responsive row-card
fallback.

**Base Info vocabulary pages** (manageable LOV categories under the package root): catalog
cards + shared Studio Base Info record form (`form.base-info-record`); CRUD API injected
through `DataSourceDefinition.operations` — never plan hand-copied modal fields. See
`references/base-info-vocab-ui.md`. Include an explicit **closed enum vs manageable** table
(closed = no vocab page / no nav — seed + badges only).

**Phase 3 UI gate (hard):** also satisfy `references/package-ui-gate.md` and
`docs/standards/package-ui.md` — page→living-reference mapping table, generalized acceptance
checklist (or equivalent covering every baseline row), ASCII main/rail for every deep editor
with field placement, and no “sidebar = read-only text” without [`ui-inspector-rail.md`](../../../docs/standards/ui-inspector-rail.md)
(cards, 1/3–2/3 KV grid, chips, **None selected**).

For every single-record editor, require a white full-height main with flat semantic sections,
the Idea Foundry inspector rail (`docs/standards/ui-inspector-rail.md`), and
separate actions. If type/locale/format selects the editor, specify a pre-create identity dialog,
persist-before-navigate to `{list}/edit/{id}`, and which discriminators are permanently locked.
Do not duplicate the content-header title in the rail. Empty inspector values are **None selected**.
Allow a mutable discriminator only when the plan states
the shared storage representation and explicitly forbids silent conversion. Put rail values
in the value column (`col-span-2`), start-aligned beside labels. Model frequently inspected related collections as compact header/list
actions with record-filtered modals and real count badges when useful. Require standard dialog
anatomy and a success sequence that closes, shows a visible toast, then refreshes all
same-data-source regions.

## 11. `## شکل API (headless)`

Bullet list of endpoints in `METHOD /path — purpose` form, following
`appendo-conventions.md` §10's REST conventions. Cover: list/read published-or-active records,
read one, history/audit endpoints if this domain has them, write endpoints, and any
domain-verb action endpoints (`POST /.../publish`-equivalent).

## 12. `## هم‌راستایی با پلتفرم`

Compressed bullet recap of every hard rule that applied (not-core, Sequelize-only, not in
bootstrap, Base Info root, naming, UI copy language, phase-1-studio-meta-is-mandatory) — this
is the "if you only read one section" summary, keep it to 8-12 bullets.

## 13. `## فازهای پیاده‌سازی (۳ فاز)`

Follow §9 of conventions. One `### فاز N — <name>` subsection per phase with: goal sentence,
bullet list of what's built, a **ممنوع** line for that phase, an "خروجی پذیرش" sentence, and a
**رولبک فاز N** sentence. Three phases is the default; only add a fourth if the domain
genuinely has a distinct fourth layer (e.g., an external-integration phase) — note the reason
if so.

**Phase 3 must be sub-phased** (see `package-ui-gate.md`): 3a nav+vocab → 3b golden
list+editor → 3c… remaining catalogs. Name `scripts/<slug>-phase3/` (modeled on
`scripts/crm-phase3/`), contract tests, and live-verify. Reject a single bullet that only says
“build N Client Component pages.”

## 14. `### چرخهٔ اصلاح پلن (عمدی)`

Reuse the reference rollback/correction protocol almost verbatim (it's platform-invariant): stop, roll
back the named layer, fix the plan document in place, rebuild from the corrected plan. Include
the same "قواعد عامل (agent)" bullet list and a closing `وضعیت اجرا` table with one row per
phase, all `⬜` for a freshly generated plan.

## 15. Closing line

One sentence: this document is the source of truth until re-implemented; the acceptance bar is
"reads like a Sequelize/Data Studio domain module, not a platform core feature, not an
installable zip package, not a raw-SQL sandbox." Close the `</div>`.

---

## Final self-check before writing the file

- [ ] Every `*_code` column has a matching Base Info category and a wired `belongsTo`.
- [ ] Every entity has a "My" ownership level with a reason (`docs/standards/my-ownership.md`). This skill
      does not stop to ask, so an undecided level is marked `assumed` and listed for the operator.
- [ ] Every FK the domain cares about appears in the association catalog with an explicit `as`.
- [ ] No `db.query` anywhere in the API-shape or server-layer prose.
- [ ] No mention of Package Manager zip install as a build path.
- [ ] No bootstrap/`controlPlaneSeed` involvement anywhere.
- [ ] Every table in the domain model has a Story + column groups + columnMeta +
      associationMeta block in the studio-meta section — none skipped.
- [ ] The classic-pain-points table and the out-of-scope list both trace back to the
      research-protocol pass, not invented ad hoc.
- [ ] Phases follow data → server → UI with rollback documented per phase.
- [ ] Every collection page has an explicit card-vs-table decision justified by information
      density; sparse collections use Data Studio-style catalog cards rather than row-card
      fallback.
- [ ] Every single-record editor names its semantic main sections, summary-rail fields, action
      footer/bar, pre-create identity flow, inline rail rows, standard modal refresh/toast flow,
      related-record buttons/badges, and any locked or explicitly safe mutable discriminator.
- [ ] Every manageable Base Info category specifies catalog cards + shared record form (not a
      custom duplicate edit modal) per `references/base-info-vocab-ui.md`.
- [ ] Closed enums are listed with **no** vocab page; manageable categories have pages.
- [ ] Phase 3 passes `references/package-ui-gate.md` (sub-phases, scaffold path, page→reference
      map, ASCII editors, **Base Components control map**, live-verify) — thin Phase 3 prose is rejected.
- [ ] Every interactive control cites a Base Components section; Kanban plans name `UiKanbanBoard`.
