---
name: appendo-release-cut
description: >-
  Local release-cut orchestrator: bump versions, git tag, reuse package zips
  unless --build-packages, optional one-shot AppEndO-Release export (--with-release).
  The cut itself is local (no Actions). vertical-product production deploy is only the
  AppEndO-vertical-product-Built tag workflow — never SSH deploy-release.sh from the PC.
  Use when the operator says release cut,
  @appendo-release-cut, انتشار, npm run release:cut, or publish platform/packages.
  If they say انتشار without a number, show the numbered menu below and wait.
  Menu items 3 (vertical-product publish) and 8 (database) were removed by issue #200: vertical-product goes through
  `npm run appendo -- release vertical-product prod` (docs/release/appendo-release.md).
  For ۱/۲/۴+, ask package rebuild and --with-release unless that message already chose them.
  Operator **ران** = `dev:ready` on `AppEndO-Platform` / `dev-mohsen` (`PORT=1000`) unless they explicitly say **main**.
---

# Local release cut (`appendo-release-cut`)

Canonical plan: [`docs/release/local-release-cut.md`](../../../docs/release/local-release-cut.md).

## Operator cue: «انتشار» (numbered menu)

When the operator writes **انتشار** (or `@appendo-release-cut` with no other intent), **do not run anything yet**. Reply using the **numbered-list template** below — **100% Persian**, wrapped in `<div dir="rtl" lang="fa">`. **Do not use Markdown or HTML tables** in chat. Use `0.` … `8.` with **bold labels** (`**کار:**` / `**توضیح:**`). Then **stop and wait** for a number unless they chose **۰** and explicitly said «برو» / «همین».

### Operator menu template (numbered list — Persian + RTL)

Wrap the following in `<div dir="rtl" lang="fa">`:

0. **هوشمند (پیشنهاد من)** — **کار:** تو محدودهٔ تغییرات را از آخرین تگ `release/v…` تشخیص می‌دهی، یک خط فارسی می‌گویی، و **همان مسیر درست** را اجرا می‌کنی (معمولاً ۳ برای فقط محصول-عمودی، ۱ برای بقیه). **توضیح:** operatore نباید خودش حدس بزند.

1. **همه مقصدها — سریع** — **کار:** برش ریلیز + bump (اگر commit جدید) + push هر سه ریپو. **توضیح:** **بدون** تست سنگین — orchestrator با `--allow-fast --fast` (از P5 سبک‌تر؛ نه lint/critical).

2. **همه مقصدها — با تست سنگین** — **کار:** مثل ۱. **توضیح:** بدون `--fast`؛ به‌علاوه `--with-test-critical` و `--with-repo-lint`؛ **P9** به‌روزرسانی ساختار DB کلون (`AppEndORelease` / `AppEndOvertical-product` via `clone:provision`، بدون ETL).

3. **فقط محصول-عمودی — حذف شد (issue #200)** — **کار:** به‌جایش `npm run appendo -- release vertical-product prod` (اول `--plan`). راهنما: `docs/release/appendo-release.md`.

4. **فقط ریلیز عمومی** — **کار:** export/push `AppEndO-Release` فقط.

5. **فقط push خصوصی** — **کار:** `git push origin main`.

6. **آزمایش بدون اجرا** — **کار:** dry-run.

7. **ادامه بعد از خطا** — **کار:** `release:cut:resume` با runId.

8. **دیتابیس — حذف شد (issue #200)** — **کار:** بخش دیتابیس همان `npm run appendo -- release vertical-product prod db` است (تغییرهای شماره‌دار + seed، بدون ETL). ETL جداست: `npm run appendo -- etl vertical-product`.

Close with: پیشنهاد معمول: **۰** یا بعد از fix کوچک محصول-عمودی → **۳**؛ بعد از persist/schema/proc روی dev → **۸** (یا **۳+۸**) قبل یا هم‌زمان با پرود.

### انتشار ۳ و ۸

Menu items **3** and **8** are gone (issue #200, no transition period). vertical-product releases, db steps included, go through `npm run appendo -- release vertical-product prod` — see `docs/release/appendo-release.md`. The old vertical-product push scripts and the publish 8 database script were removed.

### Agent implementation (menu → commands)

| # | Agent does |
|---|------------|
| **0** | `git diff --name-only $(git describe --tags --match 'release/v*' --abbrev=0 2>nul)..HEAD` (or all commits since tag). Classify scope (below). Reply in Persian which # you are running and why; then run it without asking again. |
| **1** | After the package / `--with-release` choices are known: `npm run release:cut -- --push --push-appendo-release --push-appendo-vertical-product --allow-fast --fast`. Add `--build-packages` or `--build-packages=<ids>` only if they asked to rebuild. Add `--with-release` only if they asked for the public export (once). Do not run `release:export-appendo-release` yourself. Clean tree required. vertical-product server deploy is Actions-only (see below). |
| **2** | Same pushes as **1**, plus `--with-test-critical --with-repo-lint` (P9 on). Still no package rebuild and no AppEndO-Release export unless they opted in. `vertical-product:pack` (only inside `--build-packages`) keeps its content-hash cache; `--full` only if they asked to ignore the cache. vertical-product server deploy is Actions-only (see below). |
| **3** | Removed. Run `npm run appendo -- release vertical-product prod --plan`, show the plan, then run it without `--plan` when the operator confirms. |
| **4** | Public repo only. Export with `npm run release:export-appendo-release` **once** only when they asked `--with-release`; then `release:push-appendo-release` if they want the push. Do not pack vertical-product into this repo. |
| **5–7** | Unchanged intent from menu labels. |
| **8** | Removed. `npm run appendo -- release vertical-product prod db` (add `--contract` only when the operator asks for destructive steps). |

### vertical-product server deploy is GitHub Actions only

Menu **1**, **2**, and **3** publish. They do **not** deploy from this PC.

After the Built tag `vertical-product/v*` is pushed:

- Do **not** SSH from this PC to deploy the app.
- Do **not** run `deploy-release.sh` (including with key `MohsenAsus-vertical-product-deploy`).
- The tag push starts workflow **Deploy AppEndO-vertical-product-Built to server** on **AppEndO-vertical-product-Built**.
- Print that deploy runs via GitHub Actions, then this URL, and stop:

`https://github.com/mirshahreza/AppEndO-vertical-product-Built/actions/workflows/deploy-on-push.yaml`

`npm run appendo -- release vertical-product prod` follows that run and stops with a clear message when it does not start.

### Smart scope (vertical-product-only)

Treat as **vertical-product-only** when every changed path (since last `release/v*`) matches **at least one** allow prefix and **no** deny prefix:

**Allow (examples):** `src/domain/vertical/`, `src/features/vertical-`, `src/server/domain/vertical/`, `src/core/packages/vertical-product`, `culture-packs/overlays/vertical-product.`, `scripts/vertical-product-pack/`, `workspace/platform-registry/shells/vertical-product.json`, `docs/standards/package-vertical-product`, `.claude/skills/appendo-qa-vertical-product`, `index.html` (boot title only if vertical-product).

**Deny (forces 1 or 2):** `package.json`, `releaseCutVersions`, `scripts/release-cut/`, `src/shared/` (unless single-file vertical-product-only — when in doubt use 1), `src/app/` shell, prisma, constitution, non-vertical `src/features/`.

**vertical-product-only changes:** use `npm run appendo -- release vertical-product prod` (menu 3 was removed by issue #200).

## Operator contract

- Daily work stays on `main` (commit/sync as usual).
- **One command** when ready to release:

```bash
npm run release:cut
```

Dry run (no git commit/tag, no npm pack/build):

```bash
npm run release:cut:dry-run
```

Resume after failure:

```bash
npm run release:cut:resume -- <runId>
```

## Agent rules

1. **Do not** enable GitHub Actions for release-cut (no push/tag CI triggers on this repo). vertical-product production deploy is the existing Built-repo workflow started by the `vertical-product/v*` tag. Do not also SSH `deploy-release.sh` from the operator PC.
2. Prefer **full** test pillar — refuse `--fast` unless operator explicitly passes `--allow-fast`.
3. On failure: read `dist/release-cut/<runId>/REPORT.md` and logs under `logs/`; apply whitelist repair once, then fix root cause in code.
4. **Never** put `vertical-product-*.zip` in `public-oss/` — OSS ships the platform only (no package zips).
5. Optional push: only when operator requests `npm run release:cut -- --push`.
6. **AppEndO-vertical-product locale:** repo-facing docs English; vertical-product user UI Arabic (`iq`); no Persian in vertical-product product defaults — shard `package-vertical-product-locale-policy`.
7. **AppEndO-Release export once.** It runs only with `--with-release` (or a standalone `npm run release:export-appendo-release` once). `--push-appendo-release` does not export. Do not export twice.
8. **No package rebuild unless asked.** Default is reuse of the vertical-product zip. `--build-packages` or `--build-packages=vertical-product` opts in. When vertical-product is in that set, the pack cache still applies; `--full` / `vertical-product_PACK_FORCE=1` ignores the cache. Package *versions* also bump only for ids in `--build-packages`; reused packages keep their current version so the existing zip still matches at export. A failed AppEndO-vertical-product export fails the cut and does not commit, tag, or push that repo.
9. **vertical-product package destination.** vertical-product zips go only to AppEndO-vertical-product. Never put them in AppEndO-Release.

## Flags (pass through to orchestrator)

| Flag | Meaning |
|------|---------|
| `--dry-run` | Plan + report only |
| `--bump minor\|major` | Semver bump (default patch) |
| `--publish-packages id,id` | Default `vertical-product` from manifest |
| `--skip-oss` | Skip OSS bundle + platform build |
| `--allow-dirty` | Allow uncommitted changes |
| `--push` | `git push` + push release tag (private `main`) |
| `--push-appendo-release` | Push the existing AppEndO-Release staging clone. Does **not** export. |
| `--push-appendo-vertical-product` | Export + push private **AppEndO-vertical-product** (promote ZIP, including vertical-product). Never used for the public repo. |
| `--with-release` | Run `release:export-appendo-release` **once**. Default off. |
| `--build-packages` | Rebuild every package this cut publishes. Default off (reuse zips). |
| `--build-packages=vertical-product` | Rebuild only those ids. Others must already exist. |
| `--with-test-critical` | Also run `npm run test:critical` |
| `--with-repo-lint` | Also run full-repo `npm run lint` |
| `--allow-platform-build-fail` | Finish OSS zip bundle even if `npm run build` fails |
| `--force-ui-build` | Rebuild the Vite client `dist/` even when UI sources, `vite.config.ts`, and `package-lock.json` are unchanged. Default reuses `dist/`, including the precompressed `.gz` and `.br` files, and still rebuilds `dist/server.cjs`. |
| `--sync-clone-schemas` | Force P9 clone DB structure sync (`clone:provision`) |
| `--skip-clone-schemas` | Skip P9 (fast lane default) |
| `--resume <runId>` | Continue checkpoint |

## Public repo (AppEndO-Release)

The scrubbed export (`npm ci` + build) runs **once**, and only with `--with-release` or one standalone `npm run release:export-appendo-release`. `--push-appendo-release` only pushes staging that already exists.

vertical-product is not part of this repo. Platform only — no package zips.

```bash
npm run release:cut -- --with-release --push-appendo-release
# or, standalone, still one export:
npm run release:export-appendo-release
npm run release:push-appendo-release
```

Never publish from `releases/public/` inside the private repo — staging only under `.appendo-release-staging/`.

**AppEndO-vertical-product (private):** `release:export-appendo-vertical-product` (the push to Built and the deploy are `npm run appendo -- release vertical-product prod`). Package zips are reused unless `--build-packages` includes that id. `vertical-product:pack` keeps a page content-hash cache under `runtime/vertical-product-pack-cache/` (not the package version). A version bump rebuilds the zip from cached pages and does not recompile unchanged pages. Force a pack rebuild with `npm run vertical-product:pack -- --full` or `vertical-product_PACK_FORCE=1`.

**Platform UI build (P6):** Vite is skipped when UI sources, `vite.config.ts`, and `package-lock.json` match the previous stamp and `dist/` still has its `.gz` / `.br` files. Pass `--force-ui-build` to rebuild Vite. The server bundle still runs.

## Verification before telling operator “done”

```bash
npm run test:release-cut
npm run release:cut:dry-run -- --allow-dirty --no-main-guard
```

Full cut is operator-triggered and may take a long time (lint, critical tests, vertical-product:release, build).
