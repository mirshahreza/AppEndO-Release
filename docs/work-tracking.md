# Work tracking — GitHub issues

All open work for **this repository** lives in [GitHub issues on `mirshahreza/AppEndO-Platform`](https://github.com/mirshahreza/AppEndO-Platform/issues). There is no `plans/` folder any more; it was converted to issues on 2026-12-07.

## Repository (agents — do not forget)

| Rule | Detail |
| --- | --- |
| **Where** | **`mirshahreza/AppEndO-Platform` only** — the same repo as `git remote get-url origin` in this clone. |
| **Never** | `mirshahreza/AppEndO` (legacy monolith), `AppEndO-Release` (community OSS mirror), or any other repo for operator backlog / `gh issue create` / `gh issue list` / close scripts. |
| **How** | Run `gh` from the **AppEndO-Platform** repo root (or `gh issue …` without `--repo` when `gh repo view` shows `mirshahreza/AppEndO-Platform`). Do **not** pass `--repo mirshahreza/AppEndO`. |
| **PRs** | `Closes #N` refers to issue **#N on AppEndO-Platform**, not on another repo. |

Integration branch and PR policy: [`AGENTS.md`](../AGENTS.md) §Platform git (`dev-mohsen` → `main`) — not the monolith `issue/*` worktree workflow.

## Labels

Every issue carries labels so it can be filtered:

| Group | Labels | Meaning |
|---|---|---|
| Type | `type:epic` · `type:task` · `type:decision` · `type:visual-check` · `type:resource` · `type:parity-gap` · `type:idea` | Epic = a full plan with a checklist and sub-issues. Decision / visual-check / resource = only the owner can act. Parity-gap = a private-vertical feature the legacy site has and AppEndO does not. Idea = a package idea without a design. |
| Area | `area:core` · `area:private-vertical` · `area:package` | Platform · private-vertical product · optional Studio package |
| Package | `pkg:tsk` · `pkg:crm` · `pkg:bases` · `pkg:dms` · `pkg:mail-hub` · `pkg:llm-studio` · `pkg:payments` · `pkg:api-connectors` · `pkg:infra` · `pkg:bigdata` · `pkg:adventureworks` · `pkg:chat` · `pkg:file-manager` · `pkg:db-manager` · `pkg:contact-form` · `pkg:engagement` · `pkg:shell` · `pkg:natql` · `pkg:newsletter` · `pkg:hr` · `pkg:payroll` · `pkg:forum` · `pkg:calendar` · `pkg:commerce` · `pkg:ops-modules` | Package issues only |
| Status | `status:active` · `status:design-only` · `status:raw` · `status:deferred` · `status:blocked` | Where the work stands |
| Release | `release:current` · `release:next` | Current release or the next wave |
| Owner | `owner` | Needs the owner: a decision, a visual check, a resource such as a backup or a server. Replaces the old owner backlog file. |
| Priority | `P0` · `P1` · `P2` | Where the source gave a priority |

## Useful filters

- What to build next: [`label:release:current`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Arelease%3Acurrent)
- What only the owner can do: [`label:owner`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Aowner)
- private-vertical gaps against the legacy site: [`label:type:parity-gap`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Atype%3Aparity-gap) (all are sub-issues of the "private-vertical — legacy feature parity" epic)
- Packages: [`label:area:package`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aopen+label%3Aarea%3Apackage)
- Deferred to the future (features and packages, one list): [`is:closed` + `reason:"not planned"` + `status:deferred`](https://github.com/mirshahreza/AppEndO-Platform/issues?q=is%3Aissue+is%3Aclosed+reason%3A%22not+planned%22+label%3Astatus%3Adeferred) — closed as **not planned** so they stay out of the open backlog; one epic per package or feature; reopen when that wave starts

## Rules for agents

1. **Issue before repo changes — first-turn gate.** General questions without edits need no issue. Any commit or file edit requires an open issue. One chat = one issue (`Issue #N` in the title or first message). If `#N` is missing and the prompt implies implementation, **the first reply asks once** — do **not** grep/read the codebase or scout “where to change” before the issue is confirmed. Propose and create an issue (labels below) when none exists, after operator approval. **Primary clone on `main` only** — never check out `issue/*` there (avoids thousands of spurious file changes). Edit in sibling worktree `../AppEndO-wt-<N>` on branch `issue/<N>-<short-kebab-slug>`; never add routine issue worktrees inside the `AppEndO/` directory. Open that worktree in the IDE; verify path and `git branch --show-current` before the first edit. Full rule: [`AGENTS.md`](../AGENTS.md#issue-first-git-and-pull-request).
2. New work → a new issue **on `mirshahreza/AppEndO-Platform`** with the labels above (create missing labels on this repo when needed; do not open issues on `mirshahreza/AppEndO`). A large plan is a `type:epic`; split it into sub-issues when the parts can ship separately. A future Studio package (idea or designed-but-parked) is a `type:epic` with `area:package`, `status:deferred`, `release:next`, and its `pkg:*` label, **closed as not planned** so it does not appear in the open backlog — reopen when the wave starts. Not a thin `type:idea` stub. A future platform feature follows the same rule with `area:core` (or its own `area:*`) instead of `area:package` and no `pkg:*` label.
3. Something only the owner can do → an issue with `owner` and one of `type:decision`, `type:visual-check`, `type:resource`. Do not keep a second owner list in a PR or a document.
4. A PR that finishes an issue says `Closes #N` in its body; the issue closes on merge. One issue → one sibling worktree → one branch → at most one open PR. After merge, from the primary clone on `main`, run `npm run git:issue-worktree-remove -- <N>` so `../AppEndO-wt-<N>` is removed (or `--prune-closed` for all closed issues).
5. Long-lived knowledge (specs, contracts, inventories, deploy lessons) goes in `docs/` or `specs/`, not in an issue.
6. Issue titles carry no plan numbers (`p-NN`). The old number appears once in the body ("Migrated from `plans/…`") so old links can be traced.
7. EndO Plan mode follows the same rules: it reads the code and drafts the plan with `draft_github_issue` (labels above, `[EndO]` title prefix, `parentIssueNumber` for a sub-issue of an epic). The user confirms each issue before it reaches GitHub; rollback closes a created issue as not planned.
