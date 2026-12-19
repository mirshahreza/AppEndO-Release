# App functional pass — master queue



**Rule:** process **top to bottom**. Do not reorder. Status: `pending` · `NEXT` · `PASS` · `FAIL→fixed` · `skip` (reason in Notes).



**Base URL:** `http://127.0.0.1:3200/us/studio`



Set the first `pending` row to `NEXT` when starting; only one `NEXT` at a time.



---



## Phase 1 — Appearance (`theme-designer`)



| # | id | Status | Notes |

|---|-----|--------|-------|

| 1.0 | `appearance-preflight-tests` | PASS | Run `node workspace/smoke-pass/run-appearance-automated-tests.mjs` |

| 1.1 | `appearance-shell-tab` | PASS | Full shell matrix — [`APPEARANCE.md`](./APPEARANCE.md) §Shell |

| 1.2 | `appearance-atmosphere-tab` | PASS | Full atmosphere matrix — [`APPEARANCE.md`](./APPEARANCE.md) §Atmosphere |

| 1.3 | `appearance-postflight-tests` | PASS | Re-run automated tests; portal `sidebarCollapsePolicy: rail` |



---



## Phase 2 — Settings (every section)



One row per section in [`SETTINGS.md`](./SETTINGS.md). Mark each PASS after its probe.



| # | sectionId | Status | Notes |

|---|-----------|--------|-------|

| 2.01 | `server-functions` | PASS | |

| 2.02 | `logs` | PASS | |

| 2.03 | `email` | PASS | |

| 2.04 | `pwa` | PASS | |

| 2.05 | `cache` | PASS | |

| 2.06 | `auth` | PASS | |

| 2.07 | `jwt-secrets` | PASS | |

| 2.08 | `identity-providers` | PASS | |

| 2.09 | `cultures` | PASS | |

| 2.10 | `web-fonts` | PASS | |

| 2.11 | `feedback` | PASS | |

| 2.12 | `ai-models` | PASS | |

| 2.13 | `mcp-servers` | PASS | |

| 2.14 | `eua-assist` | PASS | |

| 2.15 | `profile-fields` | PASS | |

| 2.16 | `user-attributes` | PASS | |

| 2.17 | `role-attributes` | PASS | |

| 2.18 | `session-context` | PASS | |

| 2.19 | `node-identity` | PASS | |

| 2.20 | `node-runtime` | PASS | |

| 2.21 | `platform-transfer` | PASS | Read-only / catalog — no restore |



---



## Phase 3 — Base Components (every catalog section)



One row per section in [`BASE-COMPONENTS.md`](./BASE-COMPONENTS.md).



| # | sectionId | Status | Notes |

|---|-----------|--------|-------|

| 3.00 | *(see BASE-COMPONENTS.md table)* | PASS | Bulk: set PASS per section as completed |



---



## Phase 4 — Studio routes (functional depth)



Mirror [appendo-qa-smoke-pass ROUTES](../appendo-qa-smoke-pass/ROUTES.md) — re-verify with **functional probe** column in [`STUDIO-ROUTES.md`](./STUDIO-ROUTES.md).



| # | block | Status | Notes |

|---|--------|--------|-------|

| 4.1 | Core admin routes (rows 1–40) | PASS | `cache` FAIL→fixed — transient `/api/appearance/me` timeout; immediate re-run PASS |

| 4.2 | Package / optional routes | PASS | installed package routes |



---



## Phase 5 — Finish



| # | id | Status | Notes |

|---|-----|--------|-------|

| 5.1 | `finish-gate` | PASS | LESSONS.md + operator summary |

