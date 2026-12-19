# Cloud Agent — GitHub issues

Audience: **Cloud Agents** on AppEndO. Operators rarely need this file.

## Closing issues (operatore: «issue را ببند»)

```bash
npm run git:issue-close -- <issueNumber> [optional comment in Persian or English]
```

| Path | When |
|------|------|
| **`gh issue close`** | `GH_TOKEN` (or `GITHUB_TOKEN`) is set in [environment secrets](https://cursor.com/dashboard/cloud-agents/environments) — fine-grained PAT on **`mirshahreza/AppEndO-Platform`** with **Issues: Read and write** |
| **PR housekeeping** | Default Cloud Agent token has `contents:write` but **not** `issues:write`; the script opens a squash PR with `Closes #N` and merges it (same outcome as before, one extra PR) |

Do **not** rely on bare `gh issue close` without checking exit code.

### One-time owner setup (recommended)

1. GitHub → Settings → Developer settings → Fine-grained personal access token.
2. Repository access: **AppEndO-Platform** only. Permissions: **Issues** Read and write, **Metadata** Read.
3. Cursor dashboard → Cloud Agents → **Environments** → AppEndO-Platform → **Secrets** → add **`GH_TOKEN`** (exact name; `gh` ignores other names).
4. Trigger a new environment build or start a fresh agent so the secret is injected.

Git push/pull still use the Cursor GitHub App token; only `gh` and REST issue APIs use `GH_TOKEN`.

## Reading issues

Built-in token and `cursor-github` MCP can read issues without `GH_TOKEN`.

## Related

- Issue-first git: `AGENTS.md` §Issue-first git and pull request
- Worktree cleanup after close: `npm run git:issue-worktree-remove -- <N>` (primary clone on `main`)