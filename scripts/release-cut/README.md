# Local release cut

> **Issue #200:** `release:push-appendo-private-vertical*` and `release:db-changes` (publish 3 / publish 8) were removed. Use `npm run appendo -- release private-vertical prod` — see [`docs/release/appendo-release.md`](../../docs/release/appendo-release.md).

Operator entry: `npm run release:cut` or `@appendo-release-cut`.

- **No GitHub Actions for the cut** — bump, test, and build run on your machine (no Actions minutes for the cut).
- **Not triggered by push** — only when you invoke the skill or npm script.
- **private-vertical production deploy** is not an SSH or rsync from this PC. Pushing tag `private-vertical/v*` to **AppEndO-private-vertical-Built** starts workflow `Deploy AppEndO-private-vertical-Built to server`. Do not also run `deploy-release.sh` over SSH.
- Artifacts: `dist/release-cut/<runId>/` (`REPORT.md`, `checkpoint.json`, `public-oss/`, `artifacts/packages/`).

Plan: `docs/release/local-release-cut.md`.

Public OSS lives in git repo **`AppEndO-Release`** (sibling clone `../AppEndO-Release`), not under `releases/` in the private monorepo.

```bash
npm run release:export-appendo-release
npm run release:push-appendo-release
# or: npm run release:cut -- --push-appendo-release
```

**One-time:** create public repo `AppEndO-Release` on GitHub (`gh auth login`, then `gh repo create <owner>/AppEndO-Release --public`), clone to `../AppEndO-Release`, then push. Override clone path with `APPENDO_RELEASE_REPO_PATH`.

Staging (gitignored in private repo): `.appendo-release-staging/vX.Y.Z/`.

**private-vertical (private):** `npm run release:export-appendo-private-vertical` · `npm run release:push-appendo-private-vertical` → **`AppEndO-private-vertical`**. ZIP **promoted**, not re-packed on export.

**Clone profiles (isolated DB):** exports strip `settings.json` and emit `source/settings.recommended.json` + `CLONE_PROFILE.md`. Registry: `releaseCutCloneProfiles.ts` · package deploy lines: `releaseCutPackageDeployLines.ts`. Bootstrap: `npm run clone:bootstrap -- --profile oss|private-vertical`.

**private-vertical production deploy:** `release:push-appendo-private-vertical` pushes tag `private-vertical/v*` to **AppEndO-private-vertical-Built**. That tag push is the only deploy trigger (GitHub Actions). Do not SSH `deploy-release.sh` from the operator machine after publish.
