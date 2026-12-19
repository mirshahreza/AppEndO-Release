---
name: appendo-perf-startup
description: >-
  Startup and boot performance for AppEndO: dev/prod server READY time, first client shell
  paint, cold /api/boot and bootstrap API latency, Vite/SPA gate overlap, lazy route budget.
  Use when the operator says استارت آپ, startup, boot, server ready, cold start, first paint,
  measure-boot, PERF-S, p-56, or @appendo-perf-startup. Do NOT use for general runtime
  latency, list payloads, or re-render work (appendo-perf-app), dead-code (appendo-perf-dead-code),
  security (appendo-perf-security), or all three axes (appendo-perf-full).
---

# Startup performance pass

**Category:** `perf` · **Shard (shared rules):** [`docs/standards/optimization.md`](../../../docs/standards/optimization.md) phase 0 + phase 2 (client/backend) where boot-bound.  
**Baseline ledger:** [`docs/perf/p-56-startup-baseline.md`](../../../docs/perf/p-56-startup-baseline.md)

## Scope (in)

| Layer | Signals |
|-------|---------|
| **Server** | Time to `[AppEndO] READY` · boot marks in log · `bootstrap.ts` / `bootstrapFullRuntime.ts` deferral · listen vs Vite child overlap |
| **Boot API** | `GET /api/boot` TTFB + payload size · legacy split calls (runtime-config, cultures, pwa, install) if still on path |
| **Client** | First shell paint (not stuck on `#app-boot-splash`) · `AppRouteLoading` / theme CSS hydrate (`appendo-accent-css-v3`) · lazy route / chunk on critical path |
| **Prod packaging** | `measure-boot --prod` · CJS bundle blockers noted in p-56 baseline |

## Scope (out)

- Steady-state API list latency, N+1, cache scans → **`appendo-perf-app`**
- Knip / unused files → **`appendo-perf-dead-code`**
- Secrets / auth hardening → **`appendo-perf-security`**

## Workflow

1. **Measure first** — record before numbers in the report (do not patch blind).
2. Read p-56 baseline; after meaningful fixes, append a row or update the doc in the same PR/session.
3. **Minimal diff** — one bottleneck per iteration; re-measure.
4. Finish with the optimization report template; only the **Performance** section applies — Dead code / Security = `N/A — startup pass`.

## Commands

```bash
# Server ready (dev default)
npx tsx scripts/measure-boot.ts --dev

# Production runtime (build + READY)
npx tsx scripts/measure-boot.ts --prod
npx tsx scripts/measure-boot.ts --prod --skip-build

# Boot API snapshot (dev server up)
npx tsx scripts/benchmark-api.ts http://127.0.0.1:3200 --runs 3 --json docs/perf/p-56-startup-baseline.json
```

Manual: DevTools Network on `/` → first meaningful shell (document in report).

## Discovery checklist

- [ ] Work deferred until after first `/api/boot` that should stay on cold path
- [ ] Heavy imports on server bootstrap path (`bootstrapFullRuntime` import graph)
- [ ] Client entry pulls Monaco/HeroUI/designer before shell gate opens
- [ ] Multiple boot round-trips where `/api/boot` batch already exists
- [ ] SQL control-plane cold queries on first boot API (see p-56 notes ~2s class)
- [ ] Prod bundle: Prisma/client `.ts` extension or vitest leakage blocking `dist/server.cjs`

## Non-negotiables

- Do not change admin-shell geometry or dev-auth contract while tuning boot.
- Do not run dead-code deletes on bootstrap paths without proving zero production importers (shard §1.3 dynamic imports).
- Greenfield: no parallel boot APIs or legacy aliases.

## Related skills

| Skill | When |
|-------|------|
| [`appendo-perf-app`](../appendo-perf-app/SKILL.md) | Post-boot runtime performance |
| [`appendo-perf-full`](../appendo-perf-full/SKILL.md) | Operator asked for all optimization axes |
