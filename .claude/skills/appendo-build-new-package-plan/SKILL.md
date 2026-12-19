---
name: appendo-build-new-package-plan
description: This skill should be used when the user asks to draft a plan for a new AppEndO Studio package/module — phrases like "برام یه پلن CRM بساز", "اسکیل بساز برای پکیج جدید", "برای <domain> یه پلن کامل بساز", "create a package plan for X", "draft p-packages-<slug>", or names a backlog module (CRM, Commerce, HR, Forum, Calendar, …) and asks for its plan/design/spec. Researches the domain, applies AppEndO's package conventions, and publishes the complete plan as a GitHub issue (type:epic, area:package, pkg:<slug>) at full reference depth.
---

# New Package Plan

Generate a complete plan for a new (or existing but still design-only) AppEndO Studio package
and publish it as a GitHub issue (there is no `plans/` folder; see `docs/work-tracking.md`), at the same design depth as the gold-standard
`references/section-skeleton.md` + `references/appendo-conventions.md`, then label it so it shows up in the package filters. Runs fully
autonomously in one pass — no mid-draft check-in with the user. Note explicit assumptions
inline in the output instead of pausing to ask.

## Long-running sessions

Multi-hour plans: one section at a time per `references/section-skeleton.md`, update checkpoint
`workspace/build-sessions/package-plan-<slug>/progress.json` after each section, finish by publishing the issue. See [`BACKGROUND-BUILD.md`](../BACKGROUND-BUILD.md).

## Inputs

The invocation gives a package name/slug (e.g. "CRM", "crm") and optionally extra free-text
context (specific entities the user already knows they want, constraints, a competitor to
model against). If invoked bare with just a name, proceed on research alone — do not block on
missing detail.

## Pipeline

### 1. Ground in AppEndO conventions first — before any drafting

Read, in this order:

1. `references/appendo-conventions.md` (in this skill directory) — the condensed rule set
   every generated plan must carry. This exists so a former package plan does not need
   to be re-read in full on every run.
1b. If the package touches **customers, contacts, members, or any person/organization identity**:
   read `docs/standards/identity-profile.md` and `references/platform-identity-persons.md`
   **before** drafting the domain model — apply conventions §17.
2. `references/base-info-vocab-ui.md` — shared Base Info vocabulary form + injected API (no
   duplicate edit modals per package).
3. `references/package-ui-gate.md` — Phase 3 executable UI gate (must pass before a plan is
   “UI-ready”); full shard `docs/standards/package-ui.md`.
4. Existing issues for the package: `gh issue list --label area:package --state all --search "<name>"`.
   A `type:idea` issue holds its one-line definition, prerequisite and size estimate; a `type:epic`
   issue with the package's `pkg:<slug>` label means a plan already exists (revision run, below).
   Confirm the package is not already shipped or in progress.
6. Use `references/section-skeleton.md` for prose style and section depth —
   it names exactly which sections to mirror. `references/appendo-conventions.md` is the rule set.
7. If the package's backlog category is a Studio tool/panel rather than an operational/business
   module, follow `references/section-skeleton.md` → "Which shape to use" (tool/panel branch).

### 2. Research the domain externally

Follow `references/research-protocol.md` in full: identify 2-4 leading products + 1-2
open-source alternatives via WebSearch, extract core entities/lifecycle/notorious complexity
sources, then run every candidate through the AppEndO ownership-pruning filter (does an
adjacent AppEndO subsystem already own this?). This step produces three concrete artifacts
used directly in the draft: the ownership table, the classic-pain-points table, and the pruned
entity shortlist. Do not skip straight to drafting a schema from assumption — the plan's
credibility comes from this pass being real.

### 3. Draft the document

Follow `references/section-skeleton.md` section by section, in order. It specifies the exact
heading text, table shapes, and mermaid diagrams to produce, each keyed back to a rule in
`appendo-conventions.md` or an artifact from the research pass. Do not compress or skip the
Data Studio / studio-meta section (§8 in the skeleton) — it is the most labor-intensive part
and the part that makes the plan directly executable, not merely descriptive.

For every collection page, explicitly choose card vs table from information density. A record
with only a title plus roughly 1–3 compact attributes/status values should default to cards at
all viewports; use a table only when multiple comparable columns or dense cross-row scanning
justify column alignment. Record that choice in the UX and Phase 3 sections instead of
defaulting every CRUD page to a grid. When cards are the intentional desktop presentation,
specify the Data Studio catalog pattern (`AppTableGrid presentation="cards"
cardVariant="catalog"` / `DevelopmentCatalogCardGrid`), not the stacked responsive row-card
fallback.

For every single-record editor, explicitly design the form from the Data Studio **Column
Properties** pattern: a full-height white main area with flat semantic `FormSection`s, a fixed
neutral read-only summary rail on the right, and a separate action footer/bar. Do not wrap each
section in a bordered card. If type/locale/format determines which editor or workflow is valid,
collect those identity values in a create dialog first, persist the record, then open
`{list}/edit/{id}`. Show them in the summary rail; allow a small identity-edit dialog only for
values that remain mutable, while editor-discriminating format/kind fields stay locked after
create by default. A mutable-format exception must be explicit and limited to shared storage
without silent conversion. Put rail values inline opposite labels. Model frequently inspected
related collections as compact header/list actions with record-filtered modals and real count
badges when useful. Require standard dialog anatomy and a success sequence that closes, shows a
visible toast, then refreshes all same-data-source regions.

**Phase 3 depth (hard):** UX + Phase 3 sections must pass the readiness gate in
`docs/standards/package-ui.md` before the plan is considered executable for UI work — page→pattern
mapping, ASCII main/rail per deep editor, closed-vs-manageable vocab table, Phase 3 **sub-phases**
(3a vocab → 3b golden editor → clone), scaffold path (`scripts/<slug>-phase3/` modeled on
`scripts/crm-phase3/`), and live-verify expectations. A thin “six pages according to UX” Phase 3
block (old thin style) is **rejected**. Also load `references/package-ui-gate.md` if present
alongside `base-info-vocab-ui.md`.

Draft the plan in a scratch file (not in the repo), `<slug>` = kebab-case of the package name
(e.g. `crm`, `hr-recruitment`). Body wrapped in `<div dir="rtl">…</div>`, Persian prose with
English/Latin identifiers, matching the existing package epics.

Run the skeleton's "Final self-check" list before considering the draft done.

### 4. Publish the plan as a GitHub issue in the same run

Follow `references/index-update.md` exactly: create (or convert the package's `type:idea` issue
into) a `type:epic` issue with labels `area:package`, `pkg:<slug>` (create the label if missing)
and `status:design-only`, body = the plan; text past GitHub's 65,536-character limit continues in
comments. Do this automatically without asking. Do not add `status:active` — drafting a plan does
not make it the active package.

### 5. Report back

Summarize in the final response: the issue link, the count of
domain tables/phases, and 2-3 of the biggest scope calls (what got cut to an adjacent
subsystem and why) — this is the fastest way for the user to sanity-check the automated pruning
decisions without reading the whole document.

## Re-running for the same package

If a `type:epic` issue with the package's `pkg:<slug>` label already exists, this is a revision
run, not a fresh draft — see `references/index-update.md` §4 for what to preserve (phase-status
table, header status line) versus what to regenerate; edit that issue instead of opening a new one.

## Additional resources

- **`references/appendo-conventions.md`** — the condensed rule set (package philosophy, data
  access, naming, Base Info tree shape, Edge association wiring, studio-meta contract, phase
  model, API shape, greenfield stance, **§17 platform identity**) every plan must carry forward.
- **`references/platform-identity-persons.md`** — decision tree + anti-patterns when the domain
  includes persons/organizations; pairs with `docs/standards/identity-profile.md`.
- **`references/base-info-vocab-ui.md`** — shared Base Info vocabulary form + injected API for
  package LOV settings pages (no duplicate edit modals).
- **`references/package-ui-gate.md`** — Phase 3 readiness checklist (page contracts, sub-phases,
  scaffold path); pairs with `docs/standards/package-ui.md`.
- **`references/research-protocol.md`** — the external research + AppEndO-ownership pruning
  method that produces the pain-points table, ownership table, and entity shortlist.
- **`references/section-skeleton.md`** — the literal section-by-section template, with the
  branch for tool/panel-shaped packages vs. operational-module-shaped packages, plus the final
  self-check checklist.
- **`references/index-update.md`** — how to publish the plan as a labelled GitHub issue, and the
  revision-run rules.
