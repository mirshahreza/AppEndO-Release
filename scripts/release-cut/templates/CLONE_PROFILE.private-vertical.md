# Clone profile — private vertical deploy (`private-vertical`)

Use this snapshot with a **dedicated control-plane database**, not the operator monorepo database.

| Item | Value |
| --- | --- |
| Recommended database | `{{RECOMMENDED_DATABASE}}` |
| Dev port (beside monorepo) | `{{RECOMMENDED_DEV_PORT}}` |
| Settings starter | `settings.recommended.json` |

## Bootstrap (first run)

1. Create empty SQL Server database `{{RECOMMENDED_DATABASE}}` (or run `ensure-clone-databases.sqlserver.sql` for both clone DB names).
2. From **`source/`**:

```bash
npx tsx ../AppEndO/scripts/release-cut/bootstrap-clone-profile.ts --profile private-vertical --inherit-credentials --force
npx tsx ../AppEndO/scripts/release-cut/provision-clone-database.ts --profile private-vertical
```

Or from monorepo root: `npm run clone:bootstrap -- --profile private-vertical --inherit-credentials --force` → `npm run clone:install-wizard -- --profile private-vertical` → `npm run clone:provision -- --profile private-vertical`.

3. On a **fresh** database, finish install once (headless: `clone:install-wizard`, or browser: `http://localhost:{{RECOMMENDED_DEV_PORT}}/install`) **before** `clone:provision`.
4. On a production server, start from the deploy root with `node dist/server.cjs` after setting deploy secrets env vars (see the repo root README and `DEPLOY.md`). The server installs `packages/*.zip` on first boot.