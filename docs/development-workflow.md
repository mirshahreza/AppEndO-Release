# Development workflow

AppEndO-Platform is the platform repository. Work for this repo happens on `dev-mohsen`, then merges directly into `main` of this same repository. There is no intermediate branch between `dev-mohsen` and `main`.

GitHub issues are only for recording and tracking work. They are not used to create branches.

## Concurrent chats

Concurrent chats on `dev-mohsen` each get a short-lived local branch, such as `dev-mohsen-chat-1`, and their own worktree created from `dev-mohsen`.

When the chat is done, merge that branch back into `dev-mohsen`, then delete the temporary branch and its worktree. Temporary branches are never pushed.

Each temporary chat worktree gets its own dev port and its own dev database. Delete that database when the worktree is removed.

## Source of this tree

This tree was copied from [mirshahreza/AppEndO](https://github.com/mirshahreza/AppEndO) `main` at `96aa71d066ea0ebe90bded4d3949be4c4b5b1895`.

Git history was not imported. The source history contains package content, and this repository must not contain that content. The paths left out of the copy are:

- `packages/` (every package source tree)
- package ZIP artifacts such as `scripts/git-pack/*.zip`
- `packages-storage/` and `packages-storage-overlay/` (runtime storage; not part of the source tree, and not allowed in this repo)

Package implementation that still lives inside the platform tree stays until a later extraction. Removing it now would change runtime behavior.

## Product naming in this repository

### Private vertical products (private-vertical, optional-product)

**Do not** commit filenames or documents that name or catalog **private-vertical** or **optional-product** (including Persian product names, parity/inventory roadmaps, deploy runbooks, `docs/packages/private-vertical/`, `specs/optional-product/`, `package-private-vertical-*` shards, or generated `docs/ai` reports for those products).

Legacy **code paths** (`src/domain/vertical/`, `src/server/domain/optional-product/`, …) may remain until extraction; they are not marketing names.

`src/config/appEndoPlatformRepo.ts` drives platform behavior (for example excluding private vertical pages from `docs/ai/page-edit-locks.json`).

### Packages installed from a ZIP (do not name)

The platform tree ships no package. Packages are installed later from their own ZIPs, so tracked files do not name them. **README**, product overview, and platform docs describe packages in general and the Studio **package manager**. `scripts/hygiene/no-private-vertical-keywords.mjs` (in `test:ci:guards`) fails on these names.

### Agent docs (`docs/ai/`)

- **Do** keep platform navigation: `CODEBASE_INDEX.md`, `PLATFORM_SOURCE_SCOPE.md`, `page-edit-locks.json` (platform pages only).
- **Do not** add per-product private-vertical/optional-product inventories or roadmaps under `docs/ai/`.

## Release and publish (agents — strict)

This repository is **platform source only**. It was forked without `packages/` trees, but it still carries **monolith-era release scripts** (`scripts/release-cut/`, `release:export-*`, `private-vertical:*`, `optional-product:*` in `package.json`). Those commands target **product deploy repos and private bundles** — not routine platform work.

### Default for AI agents

- **Do not** run a release, publish, export, pack, tag push, or `gh release` from this repo unless the operator **explicitly** asks for release in that chat and names the **exact** outcome (which remote, which product line, OSS vs private).
- **Do not** fold platform cleanup (docs, guards, UI) into a release PR or run release-cut “while we are here”.
- **Do not** regenerate or commit product ZIPs, registry snapshots, or `AppEndO-private-vertical` / `AppEndO-private-vertical-Built` trees from platform chats.

### Allowed when the operator did not ask for release

- `npm run ci:local` on the issue branch before merge (PR tier).
- Targeted tests related to the prompt.

### Only when the operator explicitly orders release

1. Restate scope: platform-only tag vs full product cut vs single package — get a one-line confirmation if anything is ambiguous.
2. Work from a **clean** `main` (or the branch they name), not a dirty tree with unrelated edits.
3. Prefer **`npm run release:cut:dry-run -- --allow-dirty`** first when previewing; dry-run is **not** permission to run the full cut.
4. Run the **full** gate they require (`npm run ci:local:full` / `npm run appendo -- check`) on the commit to be published; paste the plan and results before push.
5. Never push release artifacts that embed **private product names or Persian product copy** into public/OSS exports — guards live in `scripts/release-cut/ossPublicSnapshotGuard.ts`; if a guard fails, **stop** and report; do not bypass.

### Where full product release belongs

- Monolith orchestration and package folders: [mirshahreza/AppEndO](https://github.com/mirshahreza/AppEndO).
- Per-product repos and pack recipes: each vertical app’s own repository.

Shard reference (monolith copy): [`docs/standards/release-cut.md`](./standards/release-cut.md) · skill `.claude/skills/appendo-release-cut/SKILL.md` — read **before** any release the operator requests; still apply the rules above for **AppEndO-Platform**.