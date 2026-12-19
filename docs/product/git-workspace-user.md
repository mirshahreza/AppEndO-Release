# Git workspace (user guide)

The studio **Git workspace** connects AppEndO to a Git remote so builders can **stage, commit, pull, and push** platform-owned files (e.g. designer output, Server Functions, workspace assets) without leaving the browser.

It complements—but does not replace—cloning the full repository in an IDE for core platform development.

## Optional package

Git workspace is an **optional Studio package** (`git`). A fresh install **without** that package has **no Git item** in the sidebar and **no** `/api/git` API until an administrator installs the package from Package Manager. EndO plan mode and GitHub issue sync still use **platform** credentials (`platform-git`) and do not require the Git workspace package.

## What Git workspace is for

| In scope | Out of scope |
| --- | --- |
| Workspace paths AppEndO manages | Arbitrary server filesystem |
| Package and function drafts tracked in workspace | Replacing enterprise Git policy |
| Operator commits with confirm gates | Unsigned force-push to `main` without policy |

## Typical flow

1. Configure remote URL and credentials (administrator setup; may use deploy keys or PAT in vault).
2. Open **Git** from the sidebar → view **status** ([view-git-status](../how-to/git/view-git-status.md)).
3. Review **diff** for changed files ([view-diff](../how-to/git/view-diff.md)).
4. **Stage and commit** with a clear message ([stage-and-commit-changes](../how-to/git/stage-and-commit-changes.md)).
5. **Pull** before push on shared branches ([pull-from-remote](../how-to/git/pull-from-remote.md)).
6. **Push** to remote ([push-to-remote](../how-to/git/push-to-remote.md)).

Branch operations: [switch-branch](../how-to/git/switch-branch.md). Discard local changes only when intentional ([discard-local-changes](../how-to/git/discard-local-changes.md)).

## AI agent and Git writes

**Agent** mode may invoke git tools. Destructive operations can require **confirm gate** approval ([confirm-agent-destructive-action](../how-to/ai-assistant/confirm-agent-destructive-action.md)). Prefer commits from known operators for auditability.

## Relationship to contributor workflow

Contributors working on **core AppEndO** follow issue-first git in `AGENTS.md` (primary on `main`, sibling `AppEndO-wt-<N>` per issue) and `npm run ci:local` in the issue worktree. Git workspace targets **tenant/workspace** content on a deployed instance.

## Troubleshooting

| Issue | Action |
| --- | --- |
| Auth failed on push | Refresh credentials in settings/vault |
| Merge conflicts | Resolve in IDE or discard local per policy |
| Missing files | Confirm path is tracked by workspace indexer |

## Related

- [ai-assistant-user.md](./ai-assistant-user.md)
- HowTos: [how-to/git/](../how-to/README.md)
- Developers: [../developer/getting-started.md](../developer/getting-started.md)