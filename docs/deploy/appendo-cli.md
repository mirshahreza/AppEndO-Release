# `appendo` — dev, release and deploy tool (issue #200)

One tool for every product. It has no product-specific code; product differences live only in
`products/<id>.product.json`. Run it as `npm run appendo -- <command>`.

## See what is running (phase 1)

- `GET /api/about` on every instance: product, version, commit, packages with versions, last numbered
  change (`dbo.appendo_numbered_changes`), slot (`APPENDO_SLOT`) and the background-worker lock holder.
- Every database connection is named `appendo:<instance>:<role>` (SQL Server `program_name`,
  Postgres `application_name`). Role is `dev`, `app`, `script` or `edge`.
- Log lines carry `[<instance> <product>@<version>]` when `APPENDO_INSTANCE` / `APPENDO_PRODUCT` are set.
- `appendo ps` lists the instances on this machine with version, port, database and health.
- `appendo gc` lists leftover connections and one-off scripts: sessions of instances that are not running,
  `script` sessions older than 30 minutes (`--script-deadline-min`), registry rows whose process is gone.
  It closes them only with `--yes`, and only on the local database of the settings file it reads
  (it refuses the legacy MembersV2 host).

## Isolated development (phase 2)

`APPENDO_CHAT_SLOT=<n> npm run appendo -- dev <product>`

- Port `1000+n`, Vite HMR `1100+n` (rule `.cursor/rules/dev-port-per-chat.mdc`). A busy port stops the
  command; another port is never picked.
- Instance `<product>-<branch>`, database `appendo_<product>_<branch>`, files `.appendo/instance.json` and
  `.appendo/settings.json` (a copy of `settings.json` with the database renamed; not in git).
- Central list `~/.appendo/instances.json` (or `APPENDO_HOME`): which slot belongs to which worktree,
  product and branch, and which existing database belongs to which instance.
- `--database AppEnd` binds an existing database to this instance. Another instance that asks for it is
  refused until the owner allows it and the command is re-run with `--take-over`.
- `--no-start` only writes the files and the registry row.

## Package manifests and product files (phase 3)

- Each package has `packages/<id>/package.appendo.json` (same shape for all: id, version, public, platform,
  dependsOn, engine, schema/migrations/seeds/translations/assets, workers, health) plus `sources` (where its
  code lives today), `pack` (npm script for its zip), `serverModule`, `forbiddenTerms`. Default private.
- Each product has `products/<id>.product.json`: packages, engine, brand, secrets (names only), etl, forbid,
  follows, target (`git-push` to `<owner>/AppEndO-<Product>-Built` with `ssh` fallback, `source-export`, or a
  `delivery` placeholder), server (deploy root, user, slot ports, persistent paths, nginx site).
- `appendo products` validates every file; `appendo new product <name>` writes package, manifest, product file.
- Composition by list: the server loads only the vertical modules of the product's packages (release archive,
  or `APPENDO_PRODUCT` in `appendo dev`); a plain checkout keeps all.
- `forbid` guard: the build output is searched for the `forbiddenTerms` of every forbidden package; a hit stops
  the build. Boundary guard: a package imports only from the platform and its `dependsOn`; older imports are in
  `tools/appendo-cli/boundary-baseline.txt` (removals only).
- Translations: `i18n/<locale>.json` per package; platform → packages (dependency order) → product → admin
  edits in the database. The same key with different text in two packages stops the build.

## Schema needs of the release tool (phase 4)

On top of the official standard (`changes/`, see `changes/baseline/README.md`): numbered ordered changes with
checksums; `-- contract` marks a destructive change, run only by `db --contract`; `-- package: <id>` (default
platform) gives each app build its per-package minimum change, and the app install stops when the database is
behind; seeds are numbered in `seeds/NNNN_<what>.sql`.

## Release and deploy (phase 5)

```bash
npm run appendo -- check                         # all six checks (ci:local:full) + product guards, recorded for this commit
npm run appendo -- release private-vertical prod --plan   # what would happen; changes nothing
npm run appendo -- release private-vertical prod          # build, then db, then app (asks to confirm; --yes without a terminal)
npm run appendo -- release private-vertical prod app --via ssh --maintenance
npm run appendo -- release private-vertical prod db --contract   # destructive steps, only after the app that knows them is live
npm run appendo -- release private-vertical prod --resume        # continue a stopped run from the step that failed
npm run appendo -- status private-vertical prod                  # slots, versions, health, last runs (read-only)
npm run appendo -- logs private-vertical prod --lines 200
npm run appendo -- server setup private-vertical prod            # plan; --apply creates slots, units, switch, maintenance page
npm run appendo -- run-release private-vertical                 # run the released archive locally against AppEnd (also offered after an app release)
npm run appendo -- stop-release private-vertical                # stop that local run; see docs/release/appendo-release.md
```

- **One archive per release** (`~/.appendo/artifacts/<product>-<version>-<hash>.tar.gz`): `app/` (build + package
  zips), `db/` (numbered changes, seeds, `appendo-db.cjs` runner), `server/appendo-server.sh`, `appendo-artifact.json`
  (version, commit, packages, minimum change per package, known contract steps, content hash).
- **Versions go up only in `release`**: a package whose content changed bumps its patch version, the product bumps once;
  same content = same version. The bump is a `release(<product>): v<x> [skip ci]` commit plus tag `<product>/v<x>`.
- **Paths**: `git-push` (default) pushes the tree to the Built repo and tags `<product>/db/v<x>` then `<product>/app/v<x>`;
  the Built repo's `appendo-db.yml` / `appendo-app.yml` (written by the tool) run the same `appendo-server.sh` on the
  server. No run within `startTimeoutMin` = a clear stop; it never switches to ssh by itself. `--via ssh` uploads the same
  archive and runs the same script. Both share one lock per part on the server and one ledger.
- **Following a workflow run needs a GitHub token**: `APPENDO_GITHUB_TOKEN`, else `GH_TOKEN`, else `GITHUB_TOKEN`,
  else the `gh` CLI login of this machine (`gh auth token`, read at run time; never stored or printed). It needs read
  access to Actions of the Built repo; cancel needs write.
- **Workspace files** (`workspaceSync` in the product file): the archive carries `workspace-sync/`, committed files picked
  by the product's rules; `appendo-server.sh` copies it into the new slot's live workspace before the slot starts
  (through the `workspace` link, so into the persistent workspace), creates the listed empty folders and never deletes.
  private-vertical's rules are the old `deploy-release.sh` ones: `platform-registry` (page-modules, route-bindings, the private-vertical
  navigation and shell from `scripts/private-vertical-pack/registry-snapshot`), `designer` (without `audit/`, `preview-logs/`;
  only when `publish/index.json` exists) and the data-api files (edge-models, edge-apis, edge-model-studio-meta,
  `server-functions/custom/vertical-*`; only when `edge-models` exists).
- **Other old `deploy-release.sh` steps** (declared in the product file, done by `appendo-server.sh` before the slot starts):
  - `packageOverlay`: package UI is precompiled when the release is built (needs the package libraries in
    `packages-storage/libs/node_modules` of the building checkout) and merged into `packages-storage` like the old script
    (runtimes copied; an install-state file is added when missing, else only activeVersion/status/enabled are updated).
    `packages-storage` is in `server.slotCopy`: each slot has its own copy, taken from the live slot on every release
    (without `tmp/` and `locks/`), and the overlay is merged into the new slot's copy, so the serving slot never changes.
  - `server.persistent` also keeps `deploy.bootstrap.local.json` and `deploy.target.local.json` across releases.
  - `server.links`: `public` → `dist`, and `CHANGELOG.md` → `source/CHANGELOG.md` when it exists (`appFiles` ships
    `CHANGELOG.md` and the vertical SQL install folder into the app).
  - `dbTasks`: `vertical-db-objects` (the old `APPENDO_DEPLOY_VERTICAL_DB_OBJECTS` step) runs only in the `db` part, and only when
    `APPENDO_DEPLOY_VERTICAL_DB_OBJECTS=1` is set for the server run or in `<deploy root>/persistent/opt-in.env`. It first checks
    the settings target is not the legacy database (no connection), and runs with a socket guard that refuses the legacy host.
- **Windows**: `npm run ci:local` (and `appendo check`) runs `scripts/ci/run-local.sh` with Git for Windows' bash, not
  WSL's `bash.exe` (`APPENDO_BASH` overrides). In PowerShell, type `npm.cmd run appendo -- …`: PowerShell's `npm`
  drops the `--`, so flags such as `--plan` would go to npm instead of the tool.
- **db**: an empty database is first bootstrapped (baseline + install-path schema, see docs/release/appendo-release.md); a change whose `-- requires:` objects are missing is held back, not recorded; only steps the database has not applied; an applied step whose file changed stops the run; `-- contract`
  steps wait for `db --contract`, and run only when the live app's archive lists them. No backups, no SQL Server settings.
- **app**: refused when the database is behind the archive's minimum; the idle slot gets the release, must answer
  `/api/ready`, `GET /` and `/api/about` with the new version, then the switch moves and the old slot stops at once.
  When `/api/about` gives no version (a busy slot just after its start), it is asked up to five times; a wrong version fails at once.
  Background workers run only in the live slot. A failing new slot is stopped and the old one keeps serving — no
  rollback, fix forward with a new release. `--maintenance` stops the old slot first and shows the maintenance page.
- **Slot units** listen on 127.0.0.1 only and run in a systemd sandbox (`NoNewPrivileges`, `PrivateTmp`,
  `ProtectSystem=strict`, writes only below the deploy root). Units written before #327 keep working; every app release warns
  about them. `appendo server setup <product> <env>` lists them and `--apply` adds the drop-in `50-appendo-hardening.conf`,
  used from the slot's next start. A `persistent/` link to a folder outside the deploy root is added as writable at that moment:
  run `--apply` first and add later folders to the unit by hand. To listen elsewhere on purpose, set `APPENDO_LISTEN_HOST` in
  `persistent/secrets.env`, which stays `root:root 0600`.
- **`appendo check`** also reads the production dependencies: `npm audit` (high or critical stops it), registry signatures (a wrong
  one stops it) and an SBOM in `~/.appendo/sbom/<commit>.cdx.json`. Without a network it only warns.
- **Install scripts** of npm packages never run (`.npmrc`, and `--ignore-scripts` on the server). After an install on a
  developer machine run `npm run deps:rebuild`.
- **Secrets** never travel: the Built tree and the archive are scanned (values never printed); `npm run appendo -- hooks install`
  adds the same scan as a pre-commit hook.
- **Public source-export** (`appendo release appendo-public prod`): the snapshot is scanned for secrets and hygiene
  issues — vault cipher blobs (`passwordCipher` / `privateKeyCipher` / `passphraseCipher`), a real `.env` or `app.env`,
  operator `settings.json` with a non-placeholder secret, a private key (unless the line has `appendo-secret-scan: allow`),
  a personal mailbox, an operator home path, or a known infrastructure address (including the legacy MembersV2 host).
  The report is `file:line:kind` only; values are never printed. Operator
  settings, `.env`, package-storage and the old `scripts/release-cut` tree are excluded by default, and the export
  still stops if one of those files appears in the tree that would be pushed. The same scan runs again on the export
  worktree after `git add`, immediately before commit and push. `--plan` runs the same checks and pushes nothing.
  A failed scan does not rewrite history of a repository that is already public.

- **Test**: `tools/appendo-cli/__tests__/release.e2e.test.ts` runs in ci:local step 5 — fixture product, bare local Built repo
  (`APPENDO_BUILT_REMOTE_<PRODUCT>`), local "server" (`serviceManager: process`, `proxy: file`), throwaway database.

## ETL into this worktree's instance

```bash
npm run appendo -- etl private-vertical                  # incremental: npm run vertical:etl:all
npm run appendo -- etl private-vertical --first-time     # baseline: npm run vertical:etl:all -- --first-time
```

- The command comes from the product file (`etl.command`; private-vertical: `vertical:etl:all`, the Change Tracking / hash sync
  ETL). The old sample-import `vertical:etl:full` is not used.
- The product is the first item that is not a flag. Every other item goes to the ETL script exactly as typed and in
  order (`--first-time`, `--replace --confirm-replace`, `--core-only`, …); nothing is dropped or reparsed.
- It writes only into this worktree's instance database (`.appendo/settings.json`); it reads legacy read-only.
- Test: `tools/appendo-cli/__tests__/etl.test.ts` (in `test:ci`).