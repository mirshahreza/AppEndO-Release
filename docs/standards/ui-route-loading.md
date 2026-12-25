# Portal route loading (canonical loading surface)

Audience: **AI agents**. Operator-facing Settings labels are culture-driven; this shard is the contract.

**ID:** `ui.route-loading` · supersedes bar/ECG/spinner variants for shell boot and in-shell lazy routes.

## One model everywhere

Every **portal shell** (Studio admin shell, experience `DesignerPublishedShell`, future shells) and every **boot / auth / config gate** that blocks the viewport must use the same loading chrome:

| Surface | Component | Variant |
|---------|-----------|---------|
| First paint before React | `#app-boot-splash` in `index.html` | Must mirror `AppRouteLoading` fullscreen |
| Platform boot, `PortalHost`, auth/config gates | `AppRouteLoading` | `fullscreen` (default) |
| Lazy route / Suspense inside mounted shell | `AppRouteLoading` | `embedded` |
| Settings → Platform → Route loading preview | `AppRouteLoading` + `experienceOverride` | Same component |

**Forbidden for route/shell wait states:** spinners, skeleton “page shells”, translated visible status lines, ECG/heartbeat traces, progress bars under the logo, alternate private-vertical-only loaders, or hand-rolled markup that does not go through `AppRouteLoading` / `#app-boot-splash`.

**In-shell list/grid first load:** `AppTableGrid` default loading uses `AppTableGridRouteLoading` → `AppRouteLoading` `variant="embedded"`. `loadingMessage` is **sr-only** (do not show culture strings in the grid body).

**Allowed elsewhere:** list/card `UiSkeleton`, field-level placeholders, button pending spinners — those are not route loading.

## Visual contract

1. **Portal brand logo** (Settings → Portals brand for the active shell path; cached in `portalBrandCache`; AppEnd themed mark only when no portal logo applies on studio routes).
2. **Orbit border comet** — `RouteLoadingLogoOrbit` wraps the logo with shared `OrbitBorderFrame` (Base Components **orbit-border**, preset `accent`). All `OrbitBorderFrame` surfaces use the same **head-leading** comet (`dashOffsetPhase` + `orbit-border-travel` keyframes in `src/index.css`); route loading only pins sizes via `routeLoadingOrbitContract.ts`. **10px** logo-to-orbit clearance via `--route-loading-orbit-gap` on `.app-route-loading-logo-orbit.orbit-border-host` (boot static host uses the same in `index.html` critical CSS). The colored bar travels the logo perimeter from first paint: `#app-boot-splash` ships an `app-boot-orbit-static` host in `index.html` plus a **sync inline paint** script (before Vite) and critical orbit CSS; `src/boot/bootSplashOrbitPaint.ts` keeps paths in sync after logo swaps. `AppRouteLoading` uses the same React wrapper. Never render an empty orbit: skip the logo stage until a portal logo URL or AppEnd mark is available.
3. **Fullscreen atmosphere** uses `--gradient-shell-atmosphere` / accent theme vars — never a hardcoded teal-only palette.
4. **No visible loading copy.** Status text is `sr-only` (`label` prop on `AppRouteLoading`, `aria-label` on splash). Do not render culture strings in the loading stack.

`prefers-reduced-motion`: disable ring/logo motion; keep static ring at reduced opacity.

## Settings (platform config)

Stored at `platformRouteLoading` / boot `routeLoading`. Config schema version **2**.

Operators tune **only**:

| Key | Meaning |
|-----|---------|
| `logoSize` | `compact` \| `default` \| `large` \| `xlarge` (scales logo stage) |
| `logoGlow` | Show accent orbital ring around the logo |
| `logoBreathe` | Pulse animation on the orbital ring (not the logo bitmap) |
| `embedded.*` | Optional overrides for `logoSize`, `logoGlow`, `logoBreathe` on `variant="embedded"` |

Legacy v1 keys (`progressStyle`, `stackOrder`, ECG, simple line, activity stack) are **stripped on read** — do not reintroduce.

## Implementation map

| Piece | Path |
|-------|------|
| React surface | `src/components/AppRouteLoading.tsx` |
| Orbit chrome contract | `src/components/routeLoadingOrbitContract.ts` · `RouteLoadingLogoOrbit.tsx` |
| Boot splash DOM | `index.html` → `#app-boot-splash` |
| Splash bridge | `src/components/appBootSplashBridge.ts`, `dismissAppBootSplash.ts`, `scheduleAppBootSplashDismiss.ts` |
| Portal logo resolution | `src/shared/lib/portalBrandCache.ts` |
| Experience from boot/settings | `src/shared/hooks/useRouteLoadingExperience.ts` · `src/shared/api/contracts/routeLoading/` |
| CSS | `src/index.css` (`.app-route-loading*`, `.app-boot-*`) |
| Reveal / cover | `src/shared/ui/shell/ShellFormattedReveal.tsx`, `ShellChromeEnter`, `ShellRouteEnter` |

Keep `#app-boot-splash` and `AppRouteLoading` fullscreen **pixel-aligned** when changing markup or CSS.

## Shell lifecycle (unchanged)

See [`ui-core.md`](./ui-core.md) § Shell loading — alive surface, `ShellFormattedReveal`, dismiss splash only after the cover is gone (no crossfade while the splash still hides it). This shard defines **what** paints on the cover, not the reveal timing.

**First open, what may block it:** the built page's `<head>` starts `/api/boot`, `/api/auth/me`, the package boot modules and the culture's translation bundle while the app code downloads (`scripts/vite/firstRequestsScript.ts` → `src/shared/api/firstRequests.ts`). `/api/boot` answers everything in one response. No synchronous request in `index.html`. The English texts are not in the entry: `src/core/culture/englishCatalog.ts` loads them on demand, and `CultureProvider` shows its `fallback` until some text is there, so do not read a translation at module level. A built-in menu icon goes in `packs/tablerMenuIcons.js` or `packs/lucideMenuIcons.ts`. The page and shell of the address are requested as soon as the boot answer is there (`resolveExperienceMountForPathname`, with or without a culture prefix); likely next pages only after the splash has gone.

## Checklist for new portals / routes

1. `LazyBoundary` (`src/components/lazyComponent.tsx`) with `fallback={<AppRouteLoading variant="embedded" logoSrc={…} logoAlt={…} />}` around lazy pages in a shell; load the page with `lazyComponent`.
2. Full-screen gates: `<AppRouteLoading />` or with explicit portal brand props — **never** a custom loader.
3. New boot paths: extend splash logo sync in `index.html` / `appBootSplashBridge` if a new brand source is needed — still one logo + ring layout.
4. Do not pass visible `label` for marketing copy; optional `sr-only` English status only.
5. When adding fields to platform route-loading config, bump schema version and update this shard + `projectStandards` id `ui.route-loading`.