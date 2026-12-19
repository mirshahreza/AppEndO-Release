# Compatibility Pointer

Canonical policy locations:
- `AGENTS.md` (always-on + single precedence + Platform git `dev-mohsen` → `main`)
- `docs/standards/INDEX.md` (topic map → one shard)
- Runtime index: `/api/project-standards` · `src/config/projectStandards.ts`

Work on **`dev-mohsen`**; ship via PR to **`main`** (never commit directly to `main`). Run `npm run ci:local` on the PR branch before merge; never run tests or CI on GitHub Actions. Full rule: `AGENTS.md` §Platform git (`dev-mohsen` → `main`).

Do not add policy rules in this file. Keep this file as a pointer only.