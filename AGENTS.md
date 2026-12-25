# AI Coding Standards (hub)

Audience: **AI agents**. The operator does not read these files. Load **one topic shard** per task — never the whole `docs/standards/` folder.

## GitHub Actions: never run tests or CI here

Never run AppEndO tests or CI on GitHub Actions. The CI workflow is disabled in this repository's GitHub Actions settings and must not be re-enabled — do not turn it back on in the UI, and do not restore automatic `push` / `pull_request` triggers. GitHub-hosted minutes cost money.

Local CI has two tiers, so merges do not wait on the slow checks:

- **PR tier — before every merge:** `npm run ci:local` runs only **Typecheck** and **Unit tests and guards** for your diff vs `origin/main`, in parallel. It needs no SQL Server and takes no lock, so several issue worktrees can run it at once. State the results in the PR.
- **Release gate — at publish time:** `appendo release` already refuses a commit without a passing `npm run appendo -- check`, and that check now runs **all six** (`ci:local:full`, incl. Build and the SQL Server e2e) on the commit being released. A failure stops the release before anything changes.
- **Batch tier — optional, on `main`:** `npm run ci:local:batch`, on a clean checkout of `origin/main`, runs every check the commits since the last green batch need, so a break is found before release day. A commit that passed it is not checked again by `appendo check`. On failure it lists the commits merged since the last green batch.

Preview either plan with `npm run ci:local:plan` (add `-- --batch`). `npm run ci:local:full` runs all six on any checkout. The six checks are:

1. Typecheck — `tsc` error count must not exceed `scripts/ci/tsc-error-baseline.txt`, and tsc must report no undefined names (`scripts/ci/check-undefined-names.mjs`)
2. Unit tests and guards — `test:ci:guards`, `test:ci`, `test:ci:security` (apart, because Windows limits the length of one command), model column snapshot (`control-plane-model-columns.ts`), operator-script allowlist; `test:ci:release` (a few slow tests) only in `ci:local:full` / `appendo check` and the batch tier
3. Build — `npm run build:app`, alone (not alongside tsc)
4. Model columns vs database
5. SQL Server e2e
6. Prod startup to `/api/ready`

The merge does not depend on GitHub checks. GitHub Actions is used only for the deploy workflow in the **AppEndO-private-vertical-Built** repository.

تست‌ها و CI این مخزن هیچ‌وقت روی GitHub Actions اجرا نمی‌شوند چون هزینه دارد؛ گردش‌کار CI در تنظیمات Actions گیت‌هاب غیرفعال است و نباید دوباره روشن شود. قبل از هر مرج چک‌های سبک (`ci:local`: تایپ‌چک و تست واحد) را محلی اجرا کنید؛ چک‌های سنگین (build و e2e روی SQL Server) موقع انتشار با `appendo check` روی همان کامیت اجرا می‌شوند و اگر رد شوند انتشار متوقف می‌شود؛ `ci:local:batch` روی main اختیاری است.


## Precedence (canonical — do not fork)

When instructions conflict, this order wins:

| # | Source | Governs |
|---|--------|---------|
| 1 | [`.specify/memory/constitution.md`](.specify/memory/constitution.md) | Architecture, security, FSD import graph, SDD |
| 2 | Approved `specs/<feature>/` | Feature scope |
| 3 | **This hub** (always-on) + **one** [`docs/standards/`](docs/standards/INDEX.md) shard | Product / UI / API constraints |
| 4 | [`src/ARCHITECTURE.md`](src/ARCHITECTURE.md) | Structural map |
| 5 | [`src/config/projectStandards.ts`](src/config/projectStandards.ts) | Machine **index** of the same rules (`GET /api/project-standards`, `get_project_standards`). Not a second policy. |
| 6 | Session prompt | Current task |

**Inside UI:** [`ui-design-system.md`](docs/standards/ui-design-system.md) (tokens) → [`ui-core.md`](docs/standards/ui-core.md) (interaction) → `ui-dialog` / `ui-toolbar` / `ui-grid` / `ui-inspector-rail` / `crud-pages` → feature shards (`data-studio-modeler`, `package-ui`, …). A feature shard may mark an explicit **exception**.

## Always-on

1. **Prompt scope only.** Work strictly on what the current operator prompt explicitly requests. Do not edit, refactor, fix, test, or extend anything outside that scope — no drive-by cleanup, unrelated lint fixes, opportunistic improvements, or implied follow-on work. Minimum necessary reads and edits to fulfill the prompt are in scope; everything else is not. If the prompt is ambiguous or the goal requires touching out-of-scope code, **stop and ask** — do not assume or proceed on your own.
2. **Base Components first.** Every UI control comes from `/studio/base-components` (`pageKey: base-components`, catalog `src/features/base-components/`). No raw HTML form inputs/checkboxes/textareas, no ad-hoc HeroUI, no parallel base widgets when a catalog section exists. Match the living sample (component, props, size, intent, chrome).
3. **Greenfield.** One contract per feature. No dual parsers, legacy aliases, runtime migration, or `@deprecated` shims. Shard: [`greenfield.md`](docs/standards/greenfield.md).
4. **English-only production source** (TS/TSX/JSON under `src/` and `public/`). Exceptions: culture translation paths, `rtlScriptPreviewSamples.ts`, multilingual columns in `database.ts` seeds — see [`ui-core.md`](docs/standards/ui-core.md) §English-only (production). Enforce with `npm run hygiene:english-copy`. Markdown `docs/` exempt.
5. **FSD downward only.** `features/` must not import other `features/`, `widgets/` or `pages/`. `shared/` must not import `features/`, `widgets/` or `pages/`. When one screen needs two features, compose them in `widgets/<name>/` (the feature takes a render prop; the widget fills it). Page files stay thin. Enforced by `fsdImportBoundaries.test.ts`. Full graph: constitution §2.
6. **DB path.** Control-plane `base_*` tables via domain repositories, on **Sequelize** models (`controlPlaneSequelize`). External/edge data via `EdgeDbRouter` / Edge Sequelize only. The repository has **no Prisma** — do not add it back. Shard: [`data-model.md`](docs/standards/data-model.md).
7. **JWTs in HttpOnly cookies only** — never `localStorage` / `sessionStorage`. Shard: [`dev-auth.md`](docs/standards/dev-auth.md).
8. **Color / type tokens** live in [`ui-design-system.md`](docs/standards/ui-design-system.md). Semantic hues on **text, icons, badges, small objects**; large surfaces stay slate/neutral. Operator cue **“Color it”** → small-area meaning-first accents — recipe in [`ui-core.md`](docs/standards/ui-core.md).
9. **Dev auth.** Simple username/password unless the task is auth E2E. Shard: [`dev-auth.md`](docs/standards/dev-auth.md).
10. **Admin shell geometry locked.** Do not change admin-shell sidebar/header/logo **sizes, spacing, or React vs designer-published parity** unless the operator explicitly asked for a shell fix **and confirmed** the edit in that session. Shard: [`ui-core.md`](docs/standards/ui-core.md) §Admin shell geometry lock · ID `ui.admin-shell.geometry-lock`.
11. **Record audit → record events.** When tracking or history is **record-scoped** and fits the record-events model (`subject_kind` + event / payload, Timeline, change reason), use **`base_record_events`** — **no new** per-entity history, change-log, or audit tables. HTTP logs, auth audit, and other non-record ledgers stay on their own tables. Shard: [`record-event-log.md`](docs/standards/record-event-log.md) · ID `record-event-log.prefer-over-sidecar-tables`.
12. **Automatic Copilot PR review stays off.** Automatic Copilot PR review is intentionally disabled to avoid Copilot credit charges. Do not re-enable Copilot code review rulesets/workflows or request Copilot reviews without the owner's explicit approval.
13. **Never run tests or CI on GitHub Actions.** Hosted minutes cost money. The CI workflow is disabled in this repository's GitHub Actions settings and must not be re-enabled (not in the UI, and not by restoring automatic `push` / `pull_request` triggers). Before every merge, run the PR tier (`npm run ci:local`: Typecheck, Unit tests and guards) and report the results in the PR; the four heavy checks (Build, Model columns vs database, SQL Server e2e, Prod startup to `/api/ready`) run at publish time in `appendo check` (required by `appendo release`), and optionally in the batch tier on `main` (`npm run ci:local:batch`). The merge does not depend on GitHub checks. GitHub Actions is used only for the deploy workflow in **AppEndO-private-vertical-Built**. See the section above.
14. **Platform git (`dev-mohsen` → `main`).** This repo integrates on **`dev-mohsen`**; **`main` never receives direct commits** — only merged PRs. No GitHub issue gate before coding. Full rule: [Platform git (`dev-mohsen` → `main`)](#platform-git-dev-mohsen--main).
15. **Official schema standard.** Schema-path unification is the official schema standard for every agent. It does not belong to any one agent. Any schema work follows it, and a change to the standard must update its document in the same PR. A standalone plan file was not found under `docs/` when this rule was added.

16. **GitHub issues (optional backlog).** There is no `plans/` folder. Use issues when you want tracking, epics, or `owner`-labelled decisions — not as a prerequisite to edit code on `dev-mohsen`. **Always create/list/close issues on this repo (`mirshahreza/AppEndO-Platform`)** — never on the legacy `mirshahreza/AppEndO` monolith or `AppEndO-Release`; run `gh` from this clone without `--repo` pointing elsewhere. Labels and filters: [`docs/work-tracking.md`](docs/work-tracking.md).
17. **No hardcoded UI text — translation keys only.** Pages and packages never hardcode visible text. The Designer stores `*TranslationKey` props, generated code calls `culture.t(key)`, and every key ships in en/fa/ar in the product culture overlays (`culture-packs/overlays/<product>.{us,ir,iq}.json`), which sync to the DB culture bundle (`platformCultureTranslations`, admin overrides on top) and are served per culture. Shard: [`ui-i18n.md`](docs/standards/ui-i18n.md) · ID `ui.i18n.translation-keys-only` · guard `packagePagesTranslationKeys.test.ts`.

18. **A product never goes into Studio.** Installed vertical packages must not ship links or navigations to `/studio`; use portal-relative `~/…` targets, and editors open as dialogs over their list. Published pages are pinned (`page-modules` `loaderRef …@vN`): after changing a page's `latest.json`, publish `v(N+1)` and bump the pin. Shard: [`package-ui.md`](docs/standards/package-ui.md) rule 10 · ID `ui.product.no-studio-navigation`.

19. **No private vertical product names in git.** Tracked paths and text must not name the two private vertical products (English or Persian labels) or ship vertical designer draft snapshots under `workspace/`. Package runtime and culture come **only** from an **installed package ZIP**. Guard: `scripts/hygiene/no-private-vertical-keywords.mjs` (in `test:ci:guards`).

20. **Every API is described for chat.** Every API always carries enough description for the assistant to match it to what a user asks in chat (Persian and English): summary, purpose, every input field, en/fa/ar title and example prompts, output fields for reads, and risk. A new platform route ships with its description in the same change (or is listed in `nonOperationRoutes.ts` with a reason). Package operations and APIs made at runtime meet the same bar next. Shard: [`ai-mcp.md`](docs/standards/ai-mcp.md) §API descriptions for chat matching · ID `ai.api-catalog.descriptions-required` · guard `apiCatalogCoverage.test.ts`.

21. **Ask the "My" question before building.** Before a new entity, package, user-started automation, or the first list page of an entity, remind the operator and ask once: should this have a personal "My" side, or skip? Give the levels (`none`, `my-view`, `owned`, `owned-shareable`) with your suggestion first, and record the answer in the spec, plan or issue. In an unattended run do not stop: record your suggestion as `assumed`. No question for fixes, styling, refactors, vocabularies or logs. Shard: [`my-ownership.md`](docs/standards/my-ownership.md) · ID `platform.my-ownership.decide-before-build`.

Domain rules (deep links, record policy, workflow-engine testing, package UI) are **not** always-on. Load their shard when the task hits that surface.

## Platform git (`dev-mohsen` → `main`)

This rule applies to every agent working in **AppEndO-Platform**. IDE files (`CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules/`) point here.

The AppEndO **monolith** (`mirshahreza/AppEndO`) still uses issue + sibling worktree policy in its own `AGENTS.md`. Do not copy that workflow into this repository.

### Branches

- **`main`**: protected. **No direct commits or pushes.** Agents do not use `main` as the working branch for edits.
- **`dev-mohsen`**: default integration branch. Commit repo-changing work here unless the operator names another branch.

### Day-to-day

- Several operator chats may run at once; converge changes on **`dev-mohsen`**.
- **GitHub issues are optional** — not required before grep, edits, commits, or PRs.
- Before the first edit: `git branch --show-current` should be **`dev-mohsen`** (or the branch the operator named).

### Pull request and merge

- Open PRs **`dev-mohsen` → `main`** (or a short-lived branch → `main` when the operator asks).
- PR title: `[Cursor]`, `[GrokBot]`, `[Claude]`, etc. + short summary. Use `Closes #N` only when an issue should close on merge.
- Before merge: rebase or merge latest `origin/main` into the PR branch when needed; run `npm run ci:local` (PR tier) and report results in the PR body.
- Commits carry `[skip ci]`. Merge is **squash** on GitHub.
- After merge: on `dev-mohsen`, merge `origin/main` and push `origin dev-mohsen`.

### Dev port

- Run `npm run dev:ready` from this repo on **`dev-mohsen`**. See [`.cursor/rules/dev-port-per-chat.mdc`](.cursor/rules/dev-port-per-chat.mdc).

## Where to look

| Need | Open |
|------|------|
| Full topic map | [`docs/standards/INDEX.md`](docs/standards/INDEX.md) |
| Architecture / SDD | constitution · [`src/ARCHITECTURE.md`](src/ARCHITECTURE.md) |
| Where code lives | [`docs/ai/CODEBASE_INDEX.md`](docs/ai/CODEBASE_INDEX.md) · [`docs/ai/PLATFORM_SOURCE_SCOPE.md`](docs/ai/PLATFORM_SOURCE_SCOPE.md) · [`docs/development-workflow.md`](docs/development-workflow.md) · `get_feature_graph({ pageKey })` |
| What to build next | [GitHub issues labelled `release:current`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Arelease%3Acurrent) · [`docs/work-tracking.md`](docs/work-tracking.md) |
| What only the owner can do (decisions, merge approvals, visual checks, backups) | [GitHub issues labelled `owner`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Aowner) |
| In-app AppEndO Agent | [`vibe-operator-playbook.md`](docs/standards/vibe-operator-playbook.md) |

## Topic map (load one)

| Task | Shard |
|------|-------|
| Which control | Base Components `/studio/base-components` · `baseComponentCatalog.ts` |
| Color, type, space, radius, elevation, icons | [`ui-design-system.md`](docs/standards/ui-design-system.md) |
| Forms, shell loading, English copy, Color it, toasts | [`ui-core.md`](docs/standards/ui-core.md) |
| Mobile/tablet adaptation, viewport QA | [`ui-responsive.md`](docs/standards/ui-responsive.md) |
| Portal boot / lazy-route loading (logo + orbital ring) | [`ui-route-loading.md`](docs/standards/ui-route-loading.md) |
| Dialogs, wizards, access, delete confirm | [`ui-dialog.md`](docs/standards/ui-dialog.md) |
| Toolbars, buttons, WorkspaceBack, refresh | [`ui-toolbar.md`](docs/standards/ui-toolbar.md) |
| Grids, columns, paging | [`ui-grid.md`](docs/standards/ui-grid.md) |
| CRUD / tree pages | [`crud-pages.md`](docs/standards/crud-pages.md) |
| CRUD Set (unified `CrudSet` + Edit / View `RecordForm`; wizard sets props) | [`crud-set.md`](docs/standards/crud-set.md) |
| Nested editor URL + shell header | [`deep-linking.md`](docs/standards/deep-linking.md) |
| Nested-editor read-only inspector (side panel) | [`ui-inspector-rail.md`](docs/standards/ui-inspector-rail.md) |
| Data API REST | [`data-studio.md`](docs/standards/data-studio.md) |
| Data API pivot (dataset prep + request spec) | [`data-api-pivot.md`](docs/standards/data-api-pivot.md) |
| Data Studio modeler chrome | [`data-studio-modeler.md`](docs/standards/data-studio-modeler.md) |
| `base_` tables, slugs, note vs description, control-plane DB (SQL Server default, locked after setup) | [`data-model.md`](docs/standards/data-model.md) |
| Individual / Company profile | [`identity-profile.md`](docs/standards/identity-profile.md) |
| Record Policy (Capability vs Scope) | [`record-policy.md`](docs/standards/record-policy.md) |
| "My" ownership: personal side of an entity or package, owner rules | [`my-ownership.md`](docs/standards/my-ownership.md) |
| Record event log / timeline / client metadata | [`record-event-log.md`](docs/standards/record-event-log.md) |
| Package lists / editors / Phase 3 | [`package-ui.md`](docs/standards/package-ui.md) |
| Package Base Info vocab forms | [`package-base-info-vocab.md`](docs/standards/package-base-info-vocab.md) |
| Component Designer identity | [`component-designer.md`](docs/standards/component-designer.md) |
| Cache keys | [`cache-keys.md`](docs/standards/cache-keys.md) |
| API exposure (internal vs public, rate limits, client IP, nginx snippet) | [`api-exposure.md`](docs/standards/api-exposure.md) · inventory [`api-inventory.md`](docs/standards/api-inventory.md) |
| OpenAPI / Swagger | [`server-functions-openapi.md`](docs/standards/server-functions-openapi.md) |
| MCP / AppEndO Agent platform | [`ai-mcp.md`](docs/standards/ai-mcp.md) |
| Access Assistant (Studio tools · page function Allowed wizard) | [`access-assistant.md`](docs/standards/access-assistant.md) |
| Workflow Engine testing | [`workflow-engine-testing.md`](docs/standards/workflow-engine-testing.md) |
| Dead-code cleanup only | [`optimization.md`](docs/standards/optimization.md) (`dead-code`) |
| Performance pass only | [`optimization.md`](docs/standards/optimization.md) (`optimization-performance`) |
| Security pass only | [`optimization.md`](docs/standards/optimization.md) (`optimization-security`) |
| Full optimization (all three axes) | [`optimization.md`](docs/standards/optimization.md) |
| Full-app smoke (every studio route, errors + screenshots) | [`.claude/skills/appendo-qa-smoke-pass/SKILL.md`](.claude/skills/appendo-qa-smoke-pass/SKILL.md) |
| Full-app functional QA (Appearance + Settings + Base Components + routes; screenshot/fix loop, non-stop) | [`.claude/skills/appendo-qa-functional-pass/SKILL.md`](.claude/skills/appendo-qa-functional-pass/SKILL.md) |
| Startup / boot performance (READY, `/api/boot`, first shell paint) | [`.claude/skills/appendo-perf-startup/SKILL.md`](.claude/skills/appendo-perf-startup/SKILL.md) |
| Any UI surface: build, review (visual pass), responsive (phone/tablet), polish (گوگولی · خوشگل) — guards + touchstone rubric | [`.claude/skills/appendo-ui/SKILL.md`](.claude/skills/appendo-ui/SKILL.md) |
| Release and deploy any product (`appendo release`, replaces publish 3 and 8) | [`docs/release/appendo-release.md`](docs/release/appendo-release.md) |
| Custom skill index (`appendo-ui` · `appendo-build-*` · `appendo-qa-*` · `appendo-perf-*`) | [`.claude/skills/SKILLS-CATALOG.md`](.claude/skills/SKILLS-CATALOG.md) |

## Change management

1. Edit the **shard** (canonical prose).
2. Update the matching one-liner in `projectStandards.ts` (`id` + `value` + `appliesTo`).
3. Touch this hub only if always-on rules or precedence change.

`.github/copilot-instructions.md`, `CLAUDE.md`, and `README.md` are pointers only. Cursor rules [`.cursor/rules/issue-first-git.mdc`](.cursor/rules/issue-first-git.mdc) (Platform git) and [`.cursor/rules/dev-port-per-chat.mdc`](.cursor/rules/dev-port-per-chat.mdc) defer here for branch and PR policy.
