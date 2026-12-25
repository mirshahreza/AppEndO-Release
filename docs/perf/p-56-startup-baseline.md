# p-56 startup performance baseline

**Skill:** [`.claude/skills/appendo-perf-startup/SKILL.md`](../../.claude/skills/appendo-perf-startup/SKILL.md) (`@appendo-perf-startup`)

Record measurements before and after PERF-S batches. Machine-readable API snapshot:

```bash
npx tsx scripts/benchmark-api.ts http://localhost:3000 --runs 3 --json docs/perf/p-56-startup-baseline.json
```

## Manual checklist (PERF-S-0)

| Metric | How to measure | Baseline (2026-07-10 · dev) |
|--------|----------------|------------------------------|
| Server ready | `npm run dev` → log `[AppEndO] Server running` · or `npx tsx scripts/measure-boot.ts --dev` | **17.35 s** (pre) · **8.22 s** boot mark (post PERF-S) · **15.92 s** wall / **7.68 s** boot mark (2026-09-27 capture; defer `bootstrapFullRuntime` import) · **~7.3–13 s** boot mark (2026-12-02; Vite warm-up overlaps API init, SPA gate after listen) |
| Client usable | DevTools Network: `/` → first shell paint (not loading) | manual · TBD |
| Boot API TTFB | curl `/api/boot` (cold, replaces 4 calls) | **~768 ms** first hit after listen (2026-09-27 capture) · **~128 ms** warm avg (3 runs) |
| Runtime-config TTFB | curl `/api/platform/runtime-config` (cold) | **~2200 ms** (legacy path) |
| Cultures TTFB | curl `/api/platform/cultures` (cold) | **~2020 ms** (legacy path) |
| PWA config TTFB | curl `/api/pwa/config` (cold) | **~2020 ms** (legacy path) |
| Install-status TTFB | curl `/api/install/status` | **8 ms** avg (warm API benchmark) |
| Prod server ready | `npm run build && node dist/server.cjs` | **partial** — vitest CJS bundling fixed (`agentPackRuntime.ts`); Prisma `.ts` client load still blocks full prod boot |

## API snapshot (unauthenticated)

Source: [`p-56-startup-baseline.json`](./p-56-startup-baseline.json) · `runCount=3` · dev server `localhost:3000`

| Endpoint | Status | avg ms | max bytes |
|----------|--------|--------|-----------|
| **boot** | 200 | **128** | **79226** |
| health | 200 | 5 | 86 |
| install-status | 200 | 8 | 484 |
| dashboard-summary | 401 | 57 | 49 |
| chat-history-p10 | 401 | 8 | 49 |
| chat-history-p50 | 401 | 8 | 49 |
| chat-history-p100 | 401 | 8 | 49 |
| profile-me | 401 | 10 | 49 |

## Notes

- Cold boot API latency (~2 s) reflects SQL Server control-plane round-trips on first request after boot, not route-discovery cost alone.
- **`GET /api/boot`** returns runtime-config + cultures + install + pwa in one response (~79 KB warm snapshot 2026-09-27); auth bypass confirmed (200 unauthenticated). Cold first hit after boot can still be ~2 s class (SQL Server).
- Prod CJS: `gitWorkflowTemplates` + `packTestHarness`/`vitest` bundling fixed; remaining blocker is Prisma client `.ts` extension in bundled output (pre-existing packaging issue).
- Re-run this doc after each PERF-S batch and log deltas here.

## Client first open (2026-12-25)

Production build, no packages installed, SQL Server on the same machine, Chrome with an empty profile. "Usable" is when the boot splash starts to fade and no loader is left. Medians of 4 runs (20 Mbit/s, 60 ms, CPU 2x slower) and of 2 runs (5 Mbit/s, 120 ms, CPU 4x slower), old and new interleaved.

| Page | Before | After |
|------|--------|-------|
| Shell + 404 page, empty cache, HTTP/2 | 2.78 s | **2.12 s** |
| Shell + 404 page, empty cache, HTTP/1.1 | 3.08 s | **2.64 s** |
| Shell + 404 page, second open, HTTP/2 | 1.65 s | **1.24 s** |
| Shell + 404 page, second open, HTTP/1.1 | 1.73 s | **1.26 s** |
| Shell + 404 page, empty cache, weak link, HTTP/2 | 6.25 s | **4.52 s** |
| Shell + 404 page, empty cache, weak link, HTTP/1.1 | 7.41 s | **5.14 s** |
| Menu click right after opening | 1.06–1.26 s | 1.06–1.25 s (unchanged) |
| Entry chunk (raw) | 5.29 MB | **1.59 MB** |

What changed: the entry no longer carries the shared UI index, the icon set and the rich-text editor; the shell cover hidden under the splash no longer plays its 380 ms crossfade; the translation bundle fetched before boot is reused after it; a reused client build with fast CI compression is compressed again in full for a release.

The address measured here, `/us/studio/dashboard`, has no page: it opens the full shell with a "not found" page in it. The dashboard itself is `/us/studio`.

### Second step (2026-12-25)

Same machine and profiles, against the build of the first step, interleaved. Medians of 5 runs (weak link and HTTP/1.1: 3 runs).

| Page | Before | After |
|------|--------|-------|
| Dashboard (`/us/studio`), empty cache, HTTP/2 | 3.03 s | **2.38 s** |
| Dashboard, second open, HTTP/2 | 1.83 s | **1.51 s** |
| Dashboard, empty cache, weak link, HTTP/2 | 7.25 s | **6.10 s** |
| Dashboard, second open, weak link, HTTP/2 | 4.41 s | **3.16 s** |
| Shell + 404 page, empty cache, HTTP/2 | 2.06 s | **1.53 s** |
| Shell + 404 page, second open, HTTP/2 | 1.18 s | **0.95 s** |
| Shell + 404 page, empty cache, HTTP/1.1 | 2.86 s | **2.18 s** |
| Shell + 404 page, empty cache, weak link, HTTP/2 | 4.54 s | **3.90 s** |
| Menu click right after opening | 1.24 s | 1.26 s (unchanged) |
| Downloaded for the dashboard, all requests | 2.81 MB | **2.16 MB** |
| Entry chunk (raw / brotli) | 1.61 MB / 392 KB | **0.78 MB / 221 KB** |

What changed: the page head starts the first API requests while the code downloads, and `/api/boot` answers in one response; the English catalog is a chunk of its own; the built-in menu icons ship as one 2 KB file, other Tabler icons load in groups of at most 100.

The service worker threw at start (its fallback page was never precached) and cached nothing. It now starts and precaches four small files. That is a repair, not a gain in speed.

Guard: `scripts/vite/entrySizeBudgetPlugin.ts` stops a build whose entry is above 1 MB.

### Third step (2026-12-25)

Against the build of the second step, same machine and profiles, HTTP/2, old and new alternating. The opening is timed inside the page (navigation start until the splash starts to leave), 12 rounds each; these times are lower than in the tables above, which were polled from outside, so do not compare across tables.

| Page | Before | After |
|------|--------|-------|
| Menu click to page fully visible, first visit, median of 19 pages | 1.04 s | **0.58 s** |
| Dashboard, empty cache | 1.64 s | **1.53 s** |
| Dashboard, empty cache, weak link | 4.62 s | **4.14 s** |
| Downloaded until the dashboard is usable | 1.69 MB | **1.27 MB** |

What changed: pages, shells and their providers no longer pass through `React.lazy` (300 ms wait per nested fallback); the shell is built once, not once without and once with its providers; the reveal waits 40 ms instead of 140 ms when nothing is loading, and its crossfade is 180 ms instead of 340 ms; the page of the address is requested right after boot (with a culture prefix it never was); the dashboard no longer downloads the rich-text editor and the whole Lucide set; idle downloads start after the splash.

Of the click gain, about 0.18 s is the shorter crossfade. After the reveal no page added more to its content than before. Left as is: the dashboard still asks for `/api/feedback/mine`, `/api/feedback/inbox` and `/api/profile/me/editable-attributes` twice. A cached second open was not measured reliably.

## PO exit targets (p-56)

- Server ready: **≥30%** faster dev after PERF-S-1 — **achieved: ~53%** (17.35 s → 8.22 s)
- Client usable: **≥25%** faster perceived boot — manual verification pending
- `npm run test:critical` green after each batch — **256 passed** (2026-09-27) after VA manifest cache fix + admin shell test harness
