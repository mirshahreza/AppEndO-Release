# AppEndO custom skills (`appendo-{category}-*`)

Naming: **`appendo-`** + **`build` | `qa` | `perf`** + task slug. Invoke with `@appendo-…` in chat. One exception: **`appendo-ui`** is the single UI skill and covers build, review, responsive and polish (#116).

## `appendo-ui` — every UI surface

| Skill | Invoke |
|-------|--------|
| [`appendo-ui`](./appendo-ui/SKILL.md) | `@appendo-ui` — modes **build** · **review** (desktop critic loop) · **responsive** (390 / 768 / 1280 critic loop) · **polish** (soft polish inside the locks); every mode ends on the touchstone: UI style guards + rubric (`ui-design-system.md` §10–§11) |

## `appendo-build-*` — plan / CRUD build

| Skill | Invoke |
|-------|--------|
| [`appendo-build-access-assistant`](./appendo-build-access-assistant/SKILL.md) | `@appendo-build-access-assistant` |
| [`appendo-build-crud-set`](./appendo-build-crud-set/SKILL.md) | `@appendo-build-crud-set` |
| [`appendo-build-new-package-plan`](./appendo-build-new-package-plan/SKILL.md) | `@appendo-build-new-package-plan` |
| [`appendo-build-vertical-db-objects`](./appendo-build-vertical-db-objects/SKILL.md) | `@appendo-build-vertical-db-objects` — vertical-product inline SQL → `dbo.vertical_*` + verify |
| [`appendo-release-cut`](./appendo-release-cut/SKILL.md) | `@appendo-release-cut` or **انتشار** — numbered menu; local release/sync (Release + vertical-product). **انتشار ۳** = vertical-product publish only (no pack, no extra questions); pack is separate. Built-tag workflow deploys — not SSH from the PC |

## `appendo-qa-*` — Studio QA loops

| Skill | Invoke |
|-------|--------|
| [`appendo-qa-smoke-pass`](./appendo-qa-smoke-pass/SKILL.md) | `@appendo-qa-smoke-pass` |
| [`appendo-qa-functional-pass`](./appendo-qa-functional-pass/SKILL.md) | `@appendo-qa-functional-pass` |
| [`appendo-qa-vertical-product-i18n-visual-pass`](./appendo-qa-vertical-product-i18n-visual-pass/SKILL.md) | `@appendo-qa-vertical-product-i18n-visual-pass` |

## `appendo-perf-*` — optimization / performance

| Skill | Invoke |
|-------|--------|
| [`appendo-perf-full`](./appendo-perf-full/SKILL.md) | `@appendo-perf-full` — dead-code + runtime perf + security |
| [`appendo-perf-dead-code`](./appendo-perf-dead-code/SKILL.md) | `@appendo-perf-dead-code` |
| [`appendo-perf-app`](./appendo-perf-app/SKILL.md) | `@appendo-perf-app` — runtime latency, payload, re-render |
| [`appendo-perf-startup`](./appendo-perf-startup/SKILL.md) | `@appendo-perf-startup` — boot, READY, `/api/boot`, first paint |
| [`appendo-perf-security`](./appendo-perf-security/SKILL.md) | `@appendo-perf-security` |

Shard for perf axes (not startup): [`docs/standards/optimization.md`](../../docs/standards/optimization.md).

## Shared runner docs

- [`BACKGROUND-EXECUTION.md`](./BACKGROUND-EXECUTION.md) — QA / optimization runners
- [`BACKGROUND-BUILD.md`](./BACKGROUND-BUILD.md) — build/plan skills
