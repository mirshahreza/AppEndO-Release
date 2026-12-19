# AppEndO custom skills (`appendo-{category}-*`)

Naming: **`appendo-`** + **`build` | `qa` | `perf`** + task slug. Invoke with `@appendo-…` in chat.

## `appendo-build-*` — plan / CRUD / UI build

| Skill | Invoke |
|-------|--------|
| [`appendo-build-access-assistant`](./appendo-build-access-assistant/SKILL.md) | `@appendo-build-access-assistant` |
| [`appendo-build-crud-set`](./appendo-build-crud-set/SKILL.md) | `@appendo-build-crud-set` |
| [`appendo-build-new-package-plan`](./appendo-build-new-package-plan/SKILL.md) | `@appendo-build-new-package-plan` |
| [`appendo-build-frontend-design`](./appendo-build-frontend-design/SKILL.md) | `@appendo-build-frontend-design` |
| [`appendo-build-ui-playful-polish`](./appendo-build-ui-playful-polish/SKILL.md) | `@appendo-build-ui-playful-polish` |
| [`appendo-build-vertical-db-objects`](./appendo-build-vertical-db-objects/SKILL.md) | `@appendo-build-vertical-db-objects` — vertical-product inline SQL → `dbo.vertical_*` + verify |
| [`appendo-release-cut`](./appendo-release-cut/SKILL.md) | `@appendo-release-cut` or **انتشار** — numbered menu; local release/sync (Release + vertical-product). **انتشار ۳** = vertical-product publish only (no pack, no extra questions); pack is separate. Built-tag workflow deploys — not SSH from the PC |

## `appendo-qa-*` — Studio QA loops

| Skill | Invoke |
|-------|--------|
| [`appendo-qa-smoke-pass`](./appendo-qa-smoke-pass/SKILL.md) | `@appendo-qa-smoke-pass` |
| [`appendo-qa-functional-pass`](./appendo-qa-functional-pass/SKILL.md) | `@appendo-qa-functional-pass` |
| [`appendo-qa-ui-visual-pass`](./appendo-qa-ui-visual-pass/SKILL.md) | `@appendo-qa-ui-visual-pass` |
| [`appendo-qa-ui-responsive-pass`](./appendo-qa-ui-responsive-pass/SKILL.md) | `@appendo-qa-ui-responsive-pass` |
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
