# Local release cut

> **Issue #200:** `release:push-appendo-private-vertical*` and `release:db-changes` (publish 3 / publish 8) were removed. Use `npm run appendo -- release private-vertical prod` — see [`docs/release/appendo-release.md`](../release/appendo-release.md).

Operator invokes **`@appendo-release-cut`** or `npm run release:cut` after normal work on `main`. Menu **انتشار → 1** pushes private `main`, **AppEndO-Release**, and **AppEndO-private-vertical** after the operator chooses package rebuild and public export. Defaults: do not rebuild packages, do not export AppEndO-Release.

- Orchestrator: `scripts/release-cut/run-release-cut.ts`
- Plan: `docs/release/local-release-cut.md`
- **No GitHub Actions** for release (avoid Actions minutes); all heavy steps run locally.
- Public OSS ships the platform only (no package zips); **private-vertical** zips stay in private run artifacts. Staging for the public repo: `.appendo-release-staging/vX.Y.Z/`; git remote **`AppEndO-Release`** (sibling clone `../AppEndO-Release`).

Dry run: `npm run release:cut:dry-run -- --allow-dirty` (or `npx tsx scripts/release-cut/run-release-cut.ts --dry-run --allow-dirty --no-main-guard`).

**Public repo `AppEndO-Release`:** the scrubbed export runs **once**, and only with `--with-release` (or one standalone `npm run release:export-appendo-release`). `--push-appendo-release` pushes staging and does not export. Platform only — never a package zip. Do not use `releases/public/` in the private monorepo.

**Private repo `AppEndO-private-vertical`:** `npm run release:export-appendo-private-vertical` copies **full source** + `dist/` (including prebuilt `.gz` / `.br` assets) + promotes existing package zips (no pack on export). Release cut **reuses** the private-vertical zip unless `--build-packages` or `--build-packages=private-vertical` is set. A missing zip fails and names that flag. When private-vertical is rebuilt, `private-vertical:pack` still uses its content-hash cache; `npm run private-vertical:pack -- --full` or `VERTICAL_PRODUCT_PACK_FORCE=1` ignores the cache. Push: `npm run release:push-appendo-private-vertical` or `npm run release:cut -- --push-appendo-private-vertical`. Tag: `private-vertical/vX.Y.Z`. Locale: private-vertical README/templates **English**; product UI **Arabic (iq)** — **no Persian** in private-vertical seeds or repo-facing docs (`package-private-vertical-locale-policy`).

**private-vertical UI cache:** page bundles are keyed by source content hash under `runtime/private-vertical-pack-cache/` (gitignored). A package version bump, or a missing cache directory when a previous zip still matches those hashes, does not recompile unchanged pages. `--full` / `VERTICAL_PRODUCT_PACK_FORCE=1` ignores the cache.

**P6 platform build:** Vite is skipped when UI sources, `vite.config.ts`, and `package-lock.json` are unchanged and `dist/` still has its precompressed `.gz` / `.br` files. `--force-ui-build` rebuilds Vite. `dist/server.cjs` is still rebuilt. The same reuse rules apply to `npm run build:app` (orchestrator `scripts/build-app.ts`; stamp `runtime/platform-ui-build.json`). After Vite, precompress and the server bundle run in parallel. `APPENDO_PRECOMPRESS_FAST=1` (set in `ci:local` check 3) uses faster gzip/brotli levels; release/deploy builds keep full compression by default.

**Server update:** a production host can shallow-fetch a published private-vertical tag itself. See [private-vertical-github-pull.md](../deploy/private-vertical-github-pull.md). That pull seeds `node_modules` from the previous release (`cp -al`, then `npm install --no-audit --prefer-offline`, checked with `npm ls --omit=dev`) instead of a cold `npm ci`. Release cut still ends at git export/push.

P5 tests default to `test:release-cut` and `test:release-cut-packaging` (package pipelines run in P4). Optional: `--with-test-critical`, `--with-repo-lint`.

**P9 — clone database structure (no ETL):** runs after P7, before P8 export/push. Default **on** for full cut (no `--fast`); off with `--fast` or `--skip-clone-schemas`. For each relevant clone profile (`oss` when OSS is in scope; `private-vertical` when `private-vertical` is in `--publish-packages`), runs `npm run clone:provision -- --profile …` (control-plane extensions + package SQL install flags only — not legacy ETL). Extend `scripts/release-cut/cloneProfilesForSchemaSync.ts` when a new package line gets its own DB.

## Clone profiles (isolated database per git line)

Each export ships a **clone profile** so AppEndO-Release and AppEndO-private-vertical (and future `AppEndO-<Package>` repos) never reuse the private monorepo `AppEnd` database by default.

| Profile | Repo line | Recommended DB | Dev port |
| --- | --- | --- | --- |
| `oss` | AppEndO-Release | `AppEndORelease` | 3100 |
| `private-vertical` | AppEndO-private-vertical | `AppEndOVerticalProduct` | 3200 |

**Export behavior:** snapshots exclude operator `settings.json`, `.env`, `settings.json.*.tmp`, `workspace/models/` (local ONNX), endo agent runtime state dirs, and `*.onnx` blobs; each `source/` tree includes `settings.recommended.json`, `CLONE_PROFILE.md`, and `CLONE_PROFILE.json`. Push refuses dirty snapshots (`assertReleaseCutSourceSnapshotSanitized`). Clone push resets to `origin/main` before replacing the tree (drops failed local-only commits).

**Registry (extend for new packages):** `scripts/release-cut/releaseCutCloneProfiles.ts` · private deploy lines `releaseCutPackageDeployLines.ts`.

**Bootstrap on a clone:**

```bash
npx tsx scripts/release-cut/bootstrap-clone-profile.ts --profile private-vertical --inherit-credentials --force
npx tsx scripts/release-cut/provision-clone-database.ts --profile private-vertical
```

`--inherit-credentials` copies JWT/runtime secrets needed to decrypt `passwordCipher` plus SQL host material from monorepo `settings.json` (separate database name per profile).

**Windows dev (integrated SQL auth):** when `sqlcmd -E` works but Node cannot use `sa` with an empty password, run `npm run clone:install-wizard` — it creates SQL login `appendo_clone_dev` via `sqlcmd -E` (password in `.appendo-clone-work/clone-sql-login.password`, or set `APPENDO_CLONE_SQL_PASSWORD`). Full copy of `AppEnd` via backup needs ~300GB free disk on this machine; prefer wizard + `clone:provision` for schema-only clones.

**Headless flow (monorepo, recommended):** `clone:bootstrap -- --profile … --inherit-credentials --force` → `clone:install-wizard -- --profile …` (runs if install still pending) → `clone:provision -- --profile …`. `clone:provision` swaps clone `settings.json` into the monorepo, runs `schema:install-extensions`, and for `private-vertical` runs `private-vertical:install` with `--skip-legacy-parity` (greenfield DB has no ETL parity tables yet) plus `schema:install-extensions:vertical`, then restores monorepo `settings.json`.

`npm run clone:bootstrap` · `npm run clone:install-wizard` · `clone:provision` · `clone:db-from-template` (backup/restore; skip when disk is tight). On Windows use `npx tsx scripts/release-cut/... --profile oss|private-vertical` when npm swallows `--profile`. Manual private-vertical install on an empty DB: `npm run private-vertical:install -- --skip-legacy-parity`.

**Dev beside monorepo:** fixed API ports — monorepo **3000**, Release OSS **3100**, private-vertical **3200** (Vite child API+200). Set `APPENDO_SETTINGS_PATH` to the clone `source/settings.json`, then `npm run restart` from monorepo root; default **strict** mode (`APPENDO_DEV_PORT_STRICT=1`) stops only that line’s ports and refuses port hopping.
