# Phase 1 — Appearance (`/us/studio/appearance`)

**pageKey:** `appearance`  
**URL:** `http://127.0.0.1:3200/us/studio/appearance`

Use native `<select>` for page width / portal policy (`preferNativeSelect` on panel). After tests that set portal **hidden**, restore **`sidebarCollapsePolicy: rail`** via Save portal or API.

---

## 1.0 Preflight

```bash
node workspace/smoke-pass/run-appearance-automated-tests.mjs
```

PASS required before browser steps. On failure → fix code/tests → re-run.

---

## §Shell — tab «Shell & layout»

| Step | Action | Verify | Screenshot |
|------|--------|--------|------------|
| S1 | Open URL, wait for shell prefs | Tabs visible; no P0 errors | `appearance-shell-baseline.png` |
| S2 | **Accent color** — open matrix, pick different CORE swatch (e.g. Green) | Shell accent updates (nav/buttons) | `appearance-accent-matrix.png` |
| S3 | **Start collapsed** — toggle OFF → ON | Save my preferences enables when dirty | `appearance-start-collapsed-dirty.png` |
| S4 | **Page width** — native select → Fluid | Live preview: bounded canvas clears; Save enables | `appearance-width-fluid-preview.png` |
| S5 | **Save my preferences** | API 200; reload keeps Fluid | `appearance-width-fluid-saved.png` |
| S6 | Select **Bounded** → Save | `data-shell-layout-width="bounded"` after reload | `appearance-width-bounded-saved.png` |
| S7 | **Reset to portal default** (if enabled) | User override cleared; UI matches portal | `appearance-reset-user.png` |
| S8 | **Collapse sidebar** (portal rail) | Icon rail visible | `appearance-sidebar-rail.png` |
| S9 | Expand sidebar again | Full nav returns | `appearance-sidebar-expanded.png` |

### Portal defaults (admin card)

| Step | Action | Verify | Screenshot |
|------|--------|--------|------------|
| P1 | Toggle **New users collapsed** | Save portal defaults enables | `appearance-portal-dirty.png` |
| P2 | **When collapsed** → Hide completely → Save portal | Session reflects hidden | `appearance-portal-hidden-policy.png` |
| P3 | Collapse sidebar | No persistent sidebar; header **Open navigation menu** | `appearance-hidden-collapsed.png` |
| P4 | Open header nav menu | Overlay nav with search | `appearance-hidden-menu-open.png` |
| P5 | Restore **Show icon rail** → Save portal | Rail policy back | `appearance-portal-rail-restored.png` |
| P6 | **Default bounded** ON + **User width control** ON → Save | — | `appearance-portal-bounded-default.png` |
| P7 | Header **Expand page width** (`data-testid="shell-page-width-header-control"`) | Toggle expands to fluid then back | `appearance-header-width-toggle.png` |
| P8 | Set portal default bounded OFF (fluid) → Save | Header width control **hidden** | `appearance-header-control-hidden-fluid-portal.png` |

---

## §Atmosphere — tab «Atmosphere tokens»

| Step | Action | Verify | Screenshot |
|------|--------|--------|------------|
| A1 | Switch to Atmosphere tab | Token sections render | `appearance-atmosphere-overview.png` |
| A2 | **Geometric shapes** toggle | Shell pattern on/off visible | `appearance-geometric-off.png` / on |
| A3 | **Sidebar fill** slider (UI drag, not CDP only) | Sidebar frost changes; **Undo** enables | `appearance-sidebar-fill-slider.png` |
| A4 | Click **Undo** | Prior token restored | `appearance-atmosphere-undo.png` |
| A5 | **Brand color** — change one hex | Live preview / CSS vars shift | `appearance-brand-token.png` |
| A6 | Open **Primary channel** border/shadow picker | Designer popover Border/Shadow tabs | `appearance-channel-designer.png` |
| A7 | Open one **gradient picker** (e.g. Nav hover shimmer) | Popover opens, no crash | `appearance-gradient-picker.png` |
| A8 | **Reset atmosphere to catalog** — only if operator env is disposable; else skip with note | Tokens revert | optional |

Do **not** click destructive actions without rollback plan.

---

## 1.3 Postflight

1. Portal: `sidebarCollapsePolicy: rail`, note user `layoutWidth` in LESSONS if left bounded.
2. Re-run `node workspace/smoke-pass/run-appearance-automated-tests.mjs` — must pass.

Reference prior manual QA: [`workspace/smoke-pass/APPEARANCE-QA.md`](../../../workspace/smoke-pass/APPEARANCE-QA.md)
