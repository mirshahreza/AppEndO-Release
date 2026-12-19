# API exposure and rate limits — plan

> **Status:** implemented for [issue #290](https://github.com/mirshahreza/AppEndO/issues/290). The
> rules now live in [`docs/standards/api-exposure.md`](../standards/api-exposure.md) and the route
> list in [`docs/standards/api-inventory.md`](../standards/api-inventory.md). This file keeps the
> original analysis; §8's open questions were answered with the recommendations below, and the
> owner can change any of them in settings.json or the rule files.

## 1. Current state (main @ 91cc40504)

- A session gate in `src/server/bootstrapFullRuntime.ts` (`routeHost.use('/api', …)`) already sends
  every `/api` request to `requireAuth` unless it is on an inline allowlist: health, ready, boot,
  install, project-standards, pwa config/icons, runtime-config, cultures, culture bundles, `/auth/**`,
  `/workflow-hooks/**`, `/mcp`, the public package UI modules, the verticals'
  `isAnonymousApiPath` (private-vertical `/vertical/public/**` + institute logo; optional-product `/optional-product/public/**`,
  `/optional-product/iiif/**`, health), plus built-in and managed server functions whose access control is public.
- Routes mounted **before** that gate bypass it and rely on their own checks: `/api/health`,
  `/api/ready`, `/api/about`, `/api/client-diagnostics` (GET and POST), `/api/project-standards`,
  `/api/dev-session` (dev only), `/api/auth/*`, `/api/boot`, `/api/release-info/*`,
  `/api/settings/route-loading`, `/api/pwa/*`, `/api/platform/*`, `/api/install/*`, `/api/feedback/*`,
  and package APIs (`createPackageApiProxyMiddleware`, manifest `auth: public|user|admin`).
- Existing limiters (in-process, fixed window): `auth.routes.ts` 10/min on login, register,
  resend-verification, forgot/reset password, verify-email; 30/min on refresh; 10/min on login-as;
  `verticalPublicMutationRateLimit` 20/min on private-vertical member login, inquiry, track, self-registration submit
  and staff portal login-as; webhook limiter keyed by token; AI chat per user.

## 2. Finding: the app cannot see the real client IP

Express `trust proxy` is never set and the repo has no `proxy_set_header X-Forwarded-For`. Behind
nginx, `req.ip` is 127.0.0.1 for every visitor, so the limiters above count **the whole site as one
IP** (e.g. 10 logins per minute for everyone). Proposed fix (when implemented):
- nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Real-IP $remote_addr;`
  in the location that proxies to the app (a server-level line is not inherited by a location that
  sets its own `proxy_set_header`).
- Express: `app.set('trust proxy', 'loopback')` (only the local nginx may supply the IP).
- Fallback: if a request comes from the local proxy without either header, skip per-IP limits and
  log one warning instead of throttling everyone.

## 3. Proposed design: internal by default

- One reviewable registry `src/server/config/apiExposure.ts` with `CORE_PUBLIC_API_RULES`
  (`{ id, methods, path pattern or test, consumers, note }`; `:param` = one segment, trailing `/**` =
  path and below; first match wins; `/api` prefix case-insensitive, rest raw like Express).
- Verticals replace `isAnonymousApiPath` with `publicApiRules` (`verticalPublicApiRules.ts`,
  `optionalProductPublicApiRules.ts`). Package manifests (`auth: "public"`) and public server functions stay
  labeled where they are and are asked through registered resolvers.
- A front guard (`apiExposureGuard`) mounted in `bootstrap.ts` right after `applyBaseMiddleware`
  classifies every `/api` request once (cached on `req`): internal + no valid session → the same 401
  as `requireAuth`. The existing gate in `bootstrapFullRuntime.ts` reuses the same classifier
  (install promotion mounts without the front guard).
- Unlabeled or new endpoints are internal. No loopback bypass (behind nginx without the header,
  every request looks like loopback). Trusted IPs and API keys never open internal APIs.

## 4. Classification proposal (conservative)

**Public**

| Group | Endpoints | Who needs it |
|---|---|---|
| Probes | GET `/health`, `/ready`, `/about` | deploy tooling (`appendo ps/status`, slot switch call 127.0.0.1:port) |
| Shell before login | GET `/boot`, `/release-info/**`, `/pwa/config`, `/pwa/icons/:slot/file`, `/platform/runtime-config`, `/platform/cultures`, `/platform/culture-translations/bundle/:id`, `/dev-session` (dev), `/feedback/policy`, `/feedback/subjects` | login page, portals |
| Diagnostics / feedback | POST `/client-diagnostics`, POST `/feedback`, POST `/feedback/attachments` | login page, portals |
| Install | `*` `/install/**` (router refuses after install) | install wizard |
| Sign-in | POST `/auth/login`, `/auth/register`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/refresh`, `/auth/logout`; GET/POST `/auth/verify-email`; GET `/auth/me`, `/auth/config`, `/auth/oauth/:provider/:step` | panel, portal, mobile |
| Own credentials | `*` `/workflow-hooks/**` (URL secret), `*` `/mcp` (admin-issued key), `*` `/optional-product/v1/**` (optional-product API key) | webhooks, external systems |
| Package public site | GET `/packages/<id>/ui/{public-site key}` | public site |
| private-vertical | `*` `/vertical/public/**` (member login, self-registration, inquiry, track, vocab, addresses, brand, nav, my-profile/points with the member session), GET `/vertical/institutes/:id/logo` | portal, mobile app |
| optional-product | GET `/optional-product/health`, `/packages/optional-product/health`, `/optional-product/public/**`, `/optional-product/iiif/**` | public catalog |
| Dynamic | package APIs with `auth: "public"`, public built-in / managed functions | as configured |

**Becomes internal (deliberate changes)**
- GET `/api/client-diagnostics` — currently returns the freeze report to anyone.
- `/api/project-standards` — agent tooling; no anonymous need.
- `/api/auth/*` other than the list above (they already require a session; no behavior change).
- `/api/boot/config` and other admin `/platform/*` routes (already require a session).

**Newly reachable:** `/optional-product/v1/**` for API-key callers (today the gate blocks them before the
route's own API-key check runs).

## 5. Rate limits (draft)

- Fixed window per group and key. Keys: client IP; plus the signed-in user; an API key
  (`X-AppEndO-Api-Key`, stored as sha256, optionally bound to IPs) replaces the IP bucket.
- Over the limit: 429, `Retry-After`, `RateLimit-*` headers, `code: "RATE_LIMITED"`, one warn
  line per key and window.
- Settings in `settings.json` `apiExposure`: global and per-group `mode` (`enforce` / `report`
  = log only / `off`), `limit`, `windowSeconds`, `trustedProxies`, `trustedIps` (skip limits),
  `apiKeys`.
- Draft groups and defaults (per key, per window):

| Group | Default | Mode at start |
|---|---|---|
| login | 20 / 60 s | enforce |
| signup (core) | 20 / 600 s | enforce |
| password reset | 5 / 900 s | enforce |
| code / SMS sending | 5 / 600 s | enforce |
| private-vertical portal lookup (inquiry, track) | 10 / 60 s | report |
| private-vertical portal signup | 20 / 600 s | report |
| private-vertical portal write / read | 30 / 60 s · 300 / 60 s | report |
| shell bootstrap · media · session | 600 · 1200 · 120 / 60 s | report |
| public read · diagnostics · install · probes | 600 · 30 · 60 · 300 / 60 s | enforce |
| webhooks · external API · other public functions | 120 · 300 · 120 / 60 s | enforce |

- Public package APIs and functions: group inferred from the path (otp/sms/code → code sending; password → reset; register/signup → signup; login → login).
- **Iraqi carrier NAT:** many mobile users share one public IP, so per-IP enforcement on the
  private-vertical portal and mobile groups starts in `report`; prefer per-user / per-key buckets there.
- **Two slots (a/b):** in-process counters are simplest and need no new infra (no Redis). Each slot
  and each restart has its own counters, so during a slot switch a client can briefly get up to
  twice the limit. The hard cross-slot cap is nginx `limit_req`.
- The route-level limiters in §1 would be removed once the central one exists (one contract).

## 6. nginx snippets (idea)

Two opt-in files shipped next to `tools/appendo-cli/server/nginx-maintenance.conf` (added to the
upload lists in `artifact.ts` and `serverOps.ts`), included by the owner:
- http context: `geo $appendo_api_trusted` (127.0.0.1, ::1, allowlist), a `map` marking local-only
  paths (`/api/about`, `/api/install`, `/api/dev-session`, `/api/project-standards`), and
  `limit_req_zone`s — strict 20r/m for sign-in, reset and code paths; 30r/s for all `/api`.
- server block: the two `proxy_set_header` lines, `if ($appendo_api_block) { return 404; }`,
  `limit_req … burst nodelay`, `limit_req_status 429`, and a named location answering 429 JSON with
  `Retry-After: 60`. `/api/health` and `/api/ready` stay reachable from outside.

## 7. Test plan

- Registry unit tests (in `test:ci`): unlabeled and new paths are internal; every endpoint in §4 is
  public; the "becomes internal" list is internal; pattern matching (`:param`, `/**`, trailing
  slash, `/API` prefix).
- Guard HTTP tests: anonymous → 401 on internal; valid bearer → 200; anonymous → 200 on public;
  dynamic resolver (package manifest / function) labels.
- Rate-limit tests: 429 + Retry-After after N calls; separate buckets per IP; `report` mode passes;
  trusted IP skipped; API key bucket; no-header fallback.
- Vertical tests: private-vertical / optional-product rules; optional-product excluded from the private-vertical build.
- Manual: run private-vertical locally — login page, portal self-registration, member login and profile,
  mobile flows, package public site, studio after login; then the six local checks.

## 8. Open questions for the owner

1. Approve the public list and the "becomes internal" list in §4? Should `/release-info` stay
   public (the login page shows the version)?
2. Open `/optional-product/v1/**` to API-key callers?
3. Default numbers in §5, and which groups start in `report`.
4. Who edits the production nginx site (forward the client IP, include the snippets)?
5. Does any outside monitor need `/api/about`? (Draft keeps it local-only at nginx.)
6. Should other systems use an IP allowlist, an API key, or both?
