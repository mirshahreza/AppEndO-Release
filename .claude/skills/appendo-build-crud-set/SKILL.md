---
name: appendo-build-crud-set
description: >-
  Build or revise an AppEndO CRUD Set (list + optional creates, purpose patches,
  content-edit patch, delete) from APIs. Use when the user asks for a CRUD Set,
  کراد ست, list+create+edit+delete page, Users-like admin list, or names
  approve/archive/delete row actions on a collection. Do not use for a single
  standalone form, a template/empty canvas, or a package Phase 3 plan
  (use appendo-build-new-package-plan).
---

# CRUD Set

Canonical contract: [`docs/standards/crud-set.md`](../../../docs/standards/crud-set.md)  
Machine type: [`src/domain/component-designer/crudSetSpec.ts`](../../../src/domain/component-designer/crudSetSpec.ts)

The operator wizard (Client Components → **Create** → **CRUD Set**) collects the **same** `CrudSetSpec` and **only sets `CrudSet` props**. It does not generate extra chrome. Living sample: Base Components → CRUD Set (`/api/sample-mock/records` on `base_sample_mock_*`; relation includes are togglable).

Every option in the shard is a **question**. Always have a **suggestion** for each applicable option.

## Long-running sessions

Only **one** operator gate: the first collection-mode question. Then implement spec → wiring →
verify without “continue?” prompts. Checkpoint:
`workspace/build-sessions/crud-set-<pageKey>/progress.json`. See
[`BACKGROUND-BUILD.md`](../BACKGROUND-BUILD.md).

## Start here

1. Read the shard in full (`get_project_standards({ shard: "crud-set" })` or the file above).
2. Ask **first**, always (`CRUD_SET_FIRST_QUESTION`):
   > Build with my suggestions now, and you cut later? Or do you want to decide everything now?
3. Prepare a suggestion for every applicable option (shard table **Selected-piece questions**). Do not ask a blank question.
4. Fill `CrudSetSpec`:
   - **suggest-then-cut** — apply those suggestions, render one `CrudSet`. Operator cuts later.
   - **decide-now** — ask each applicable option with the suggestion shown; then render one `CrudSet`.
   Skip re-asking anything the request already stated.
5. Place **one** `CrudSet` (`src/shared/ui/CrudSet.tsx`) with that spec as props. Do not generate a parallel toolbar + grid + dialogs page. Chrome gold is Users (`UsersPageView` → `UserFilterToolbar` → `UserTableGrid`). Options gold is Base Components → CRUD Set.
6. Omit chrome for APIs the spec does not include (`CrudSet` already hides those pieces).

## Non-negotiables

- First question is the collection-mode fork. Do not render `CrudSet` before it is answered.
- Every applicable option has an assistant suggestion. Options are the questions, not hidden defaults.
- List API is required. Body is `grid`, `tree-grid`, `kanban`, or `map`.
- Pagination is a spec option (`pagination`, default on for `grid` and `kanban`). Off = no `GridPagingFooter`, full queried set in one scroll. `tree-grid` and `map` are never paged. When on, `paging` customizes the same footer.
- Sorting (`sorting`): footer sort on when pagination is on (suggest on); default field = first sortable column; default direction `asc`. Column-header sort follows `columns[].sortable`. Do not put list sort in the toolbar.
- Grid chrome (`grid`) is every operator-facing AppTableGrid public prop (classic/hero, density, fill, sticky, presentation, cards, selection, scroll, empty/loading, column layout, compact). Tree-grid omits `table-scroll`, freeze-first, and cards-per-row. Hero grid paints the paging footer as hero.
- Kanban chrome (`kanban`) when body is `kanban`: status/title/description fields; **`statusColumns`** define board columns (status is not a toolbar filter); UiKanbanBoard layout and interaction props; kanban supports pagination like grid. Wizard and living sample use `CrudSetKanbanFields`.
- Row actions (`actions.maxVisible` 1..5, default 3; `align` default end).
- Dialogs (`dialogs`): form size lg (auto-widen to 4xl when more than four fields unless maximized/full), confirm size sm, close+Escape on, confirm focus cancel, admin backdrop, standard header/footer on, side panel at end (opposite theme direction), pin and splitter off, side panel title Flags in-body (operator can change placement, pin, splitter, and title chrome). Optional `createComponent` / `editComponent` / `viewComponent` names point at a designed Edit / View (`RecordForm`). Empty generates from columns + `formPlacement`. Optional `viewKind` (`record-form` / `json` / `thread`). Patches use the Edit form. View is read-only with no submit. Delete tone stays danger.
- Create / form-patch / view bodies are `RecordForm` (Base Components → Edit / View). Side panel default is logical end for `formPlacement: side` (checkboxes, lock). Honor `formControl` and `visibleWhen`. Booleans are `CrudSetConfigCheckbox` (checkbox then label; RTL reverses). Do not duplicate a section title as the field label, wrap a checkbox in FormField, or repeat a checkbox label as both FormField and children.
- Every chrome piece except the grid is on/off (`filterBar.enabled`, `filterBar.search`, pagination, create, patches, delete, `export.enabled`, `refresh`, optional `autoRefresh` / `collectionActions`). Default refresh on. Omit the whole toolbar when the left cluster is empty and create, export, collection, auto-refresh, and refresh are all off. Do not leave Refresh always-on.
- `columns` is required: subset of list-API fields, array order = left-to-right. Each column names the dataset `field` it reads, plus `label`, `cellKind`, optional `transform` / `imageMask` / `secondaryField`+`stack` / `conditionalFormat` (when + background hex from the color picker; paints the cell) / `cardRole` / `hideBelow` / **`formPlacement` (main vs Edit/View side panel; suggest side for booleans and lock)** / `formControl` / `visibleWhen` / layout, `sortable`, `filterable`, and optional `width`. Do not dump every field. Actions column is appended last.
- Filter bar (`filterBar`) is operator-chosen: include (`enabled`, suggest on), then search on/off (suggest on), search clear (suggest on), and 0..n toolbar filters. Each filter has `field`, `label`, `controlType` (`checkbox-group` / `radio-group` / `select`), `options`, optional `optionsFrom` (`static` / `distinct-rows`), and checkbox `matchLogic`. Do not dump every column into the filter bar. Users chrome (`ToolbarSearchInput`, `ToolbarFilterCheckboxGroupItem`, `ToolbarFilterRadioGroup`, `ToolbarFilterSelect`). Column-header filters stay on the grid.
- **Responsive filter bar (required when shipping list UI):** follow **filter bar tiers** in [`.claude/skills/appendo-qa-ui-responsive-pass/SKILL.md`](../appendo-qa-ui-responsive-pass/SKILL.md) §List toolbar — tier 1 inline search + 1–2 selects; tier 2 `wide-only` for secondary enums; tier 3 `ListFilterToolbarControl` last; tier 4 grid headers only. On `lg+` never wrap a second filter row under the fixed `page-toolbar` h-14 lock (`page-toolbar-filters-cluster` + `flex-nowrap`). Optional: `useListPageToolbarScroll` + `listPageToolbarCollapsedClass` on custom list pages (gold: `UsersPageView`); shared scroll/motion contract in `listPageToolbarScrollChrome.ts` — see `ui-responsive.md` §List page scroll chrome.
- Each create has `acceptedFields`. Do not dump every create-API field.
- Form patch: read-one → dialog → edit **only** `acceptedFields` → confirm → refresh list.
- Boolean-toggle patch (purpose, exactly one boolean field): click inverts the list-row value and PATCHes. No read-one form. `toggleConfirm: false` (suggestion) applies on click; `true` confirms first.
- Export: toolbar button opens a **2xl** dialog. Header band 2: filename stem with locked `.xlsx`/`.csv` suffix plus format segmented control. Header band 3: include header. Body: column fields as wrap `AppSelectionToggle` chips (selected = mild emerald + Check; unselected = slate + X). Always export the full queried set (filters/sort applied), never the current page only. Server builds real xlsx with ExcelJS, or CSV. Do not download on the first click. No PDF.
- Delete: read-one display → rose confirm sends PK → refresh list.
- 2+ create APIs default to `AppSplitButton` (`createLayout: 'split'`). Set `adjacent` when identity needs two labeled Create buttons.
- Patch/delete actions in the last column unless a patch sets `openFromColumnId`. Content-edit defaults to the title / display / id column, not actions (`openFromColumnId: 'actions'` to override).
- Base Components only. `label` + `hint` on every generated field.
- After success: close dialog, toast, refresh list.
- Do not use hidden API Connected Form / Grid / CRUD Set starters.
- Do not generate a second list page beside `CrudSet`. The wizard only sets this component's options.

The Client Components **Create → CRUD Set** wizard is the operator path over the same spec. Do not rebuild that wizard here — fill `CrudSetSpec` and render one `CrudSet`.

## Related

- Runtime: `src/shared/ui/CrudSet.tsx`
- Living sample: `src/features/base-components/crud-set/CrudSetBaseComponentsWorkspace.tsx`
- Shard: `docs/standards/crud-set.md`
- Spec: `src/domain/component-designer/crudSetSpec.ts` (`CRUD_SET_FIRST_QUESTION`, `CrudSetCollectionMode`)
- Catalog Create menu: `src/features/component-designer/components/create-wizard/catalogCreateKinds.ts`
- List chrome: `docs/standards/crud-pages.md` · `ui-toolbar` · `ui-grid` · `ui-dialog`
