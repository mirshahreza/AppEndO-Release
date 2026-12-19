# Testing (developer guide)

AppEndO uses **Vitest** for unit and integration tests, plus targeted e2e slices (auth, SQL Server). **CI runs locally only** in this repository—GitHub Actions CI is disabled.

## Quick commands

| Command | Purpose |
| --- | --- |
| `npm run test:ci` | Main unit/integration suite |
| `npm run test:ci:guards` | Structural guards (FSD, i18n, pins, …) |
| `npm run test:ci:release` | Slow tests kept out of the PR tier (release tooling, package export, boot idempotency, AI e2e smokes); run by `ci:local:full` / `appendo check` and the batch tier |
| `npm run test:critical` | High-signal auth, AI, MCP, secrets subset |
| `npm run ci:local` | Merge gate (PR tier) — Typecheck + Unit for your diff vs `origin/main`, in parallel, no SQL Server, no lock |
| `npm run ci:local:batch` | Batch tier on a clean `origin/main` checkout — every check the commits since the last green batch need |
| `npm run ci:local:plan` | Print which checks would run (no execution); add `-- --batch` for the batch tier |
| `npm run ci:local:full` | All six checks (same as `CI_LOCAL_FULL=1`) |

See [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) for the exact local sequence.

## Six local merge checks

Planning logic: `scripts/ci/ciLocalPlan.ts` (override base with `CI_LOCAL_BASE_REF`, force all with `CI_LOCAL_FULL=1`).

1. **Typecheck** — `tsc` vs baseline + undefined names script (incremental: per-worktree `.cache/tsc-ci.tsbuildinfo`, seeded from and written back to `<parent of the repo>/.appendo-tsc-cache/ci.tsbuildinfo`; ~30 s warm instead of ~100 s; `CI_LOCAL_TSC_INCREMENTAL=0` for a plain run)
2. **Unit tests and guards** — `test:ci:guards`, `test:ci`, `test:ci:release` (full / batch only), model column snapshot (`control-plane-model-columns.ts`), operator-script allowlist. `test:ci` excludes the guard files so they do not run twice
3. **Build** — `npm run build:app` (alone, not parallel with tsc)
4. **Model columns vs database**
5. **SQL Server e2e**
6. **Prod startup** — bundle reaches `/api/ready`

Documentation-only PRs skip every check. SQL checks (4–6) need `MSSQL_SA_PASSWORD` only when selected.

### Two tiers

- **PR tier** (`ci:local`, default): only checks 1–2, run in parallel (`CI_LOCAL_SERIAL=1` runs them one after the other). `test:ci` and `test:ci:release` use 75% of the logical cores as vitest workers (`CI_LOCAL_VITEST_WORKERS`, a count or a percentage, overrides it; `vitest.config.ts` keeps 50% for everyday runs). Checks 3–6 are deferred. With no SQL check in the plan the run takes no `ci:local` lock, so worktrees do not queue behind each other.
- **Release gate**: `appendo release` requires a passing `npm run appendo -- check` for the released commit, which runs all six (`ci:local:full`) and records the commit as green. This is where Build and the SQL Server e2e always run.
- **Batch tier** (`ci:local:batch`, optional): run on a clean checkout of `origin/main` (`git switch --detach origin/main`) to find a break before release day; `appendo check` skips the run for a commit that already passed it. It plans from the diff since the last green batch, which is kept per machine in `<parent of the repo>/.appendo-ci-batch.json` (`scripts/ci/ci-batch-state.mjs`; override with `APPENDO_CI_BATCH_STATE`). With no green batch recorded it runs all six. On success it records `HEAD`; on failure it lists the commits merged since the last green batch, so the culprit is one of a few PRs. Losing the state file only makes the next batch a full run.

Report plan summary and results in PR body; squash merge after every check the PR tier selects passes.

## Writing useful tests

- Test **behavior** and regressions, not implementation trivia
- Colocate tests as `__tests__` or `*.test.ts` near domain
- Guards encode architecture (import boundaries, translation keys, no studio links in private-vertical, page pins)

## Auth testing

Auth e2e and OAuth tests run in `test:critical` and full CI. Use dev auth defaults unless task is auth e2e ([dev-auth.md](../standards/dev-auth.md)).

## Workflow engine

Specialized testing guidance: [workflow-engine-testing.md](../standards/workflow-engine-testing.md).

## QA skills (optional passes)

Full-app smoke/functional QA live in [`.claude/skills/appendo-qa-*`](../../.claude/skills/)—operator-driven, not CI.

## Related

- [getting-started.md](./getting-started.md)
- [deployment.md](./deployment.md)
- [faq-dev.md](./faq-dev.md)