# App functional pass — session log



Append one line per surprise, blocker, or P2 deferral.



Format: `YYYY-MM-DD | {phase}/{id} | {note}`



---



2026-09-26 | 1/appearance | Phase 1 executed via `workspace/functional-pass/run-functional-pass.mjs` (Playwright + Chrome channel); portal restored to `sidebarCollapsePolicy: rail` after hidden-policy probe.

2026-09-26 | 3/shell-foundation | Vitest liveness failed on `boundedMaxWidth` / `boundedEdge` — fixed by wiring layout width controls in `ShellFoundationBaseComponentsWorkspace.tsx`.

2026-09-26 | 4/cache | Transient `net::ERR_CONNECTION_TIMED_OUT` on `/api/appearance/me` during long queue; page load OK on immediate re-probe (not an app defect).

2026-09-26 | 4/packages | Runner nav heuristic skipped packages on home text; manual package sweep PASS (installed package routes).

2026-09-26 | 4/vertical-* | skip — vertical-product package routes not in studio nav (same as smoke ROUTES.md).

2026-09-26 | 1/A8 | Reset atmosphere to catalog not clicked (non-disposable env — per APPEARANCE.md).

2026-09-26 | P2 | User `layoutWidth` may remain `bounded` after width matrix; portal default bounded toggled during portal probes — see appearance screenshots if reverting manually.

