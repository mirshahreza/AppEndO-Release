# Development auth preset

> **Shard:** `dev-auth`

During active development, auth stays on **simple username/password** — no login OTP, email-verify gate, or public registration.

- Preset: `M0_DEV_SIMPLE_AUTH_PRESET` in `src/server/config/m0DevAuthPreset.ts`.
- Enforced on non-production boot (`ensureDevSimpleAuthSettings`) and `npm run setup`.
- Do **not** enable `authOtpEnabled`, `authEmailVerifyRequired`, or `authRegistrationEnabled` in Settings/seeds/AI unless task is auth E2E testing (`M0_DEV_AUTH_PRESET` in test harness only).
- Production/staging operators enable OTP/verification in Settings when needed.

## Browser session persistence (locked — do not regress)

**Goal:** stay signed in across tab close, reboot, and access-token expiry (15 min) while refresh token remains valid (7 days).

| Layer | Rule |
|-------|------|
| **Storage** | `access_token` + `refresh_token` in **HttpOnly** `SameSite=Lax` cookies only — **never** `localStorage` / `sessionStorage` for JWTs. |
| **Boot** | `AuthProvider` → `restoreBrowserSession()` in `src/shared/api/authSession.ts`: `GET /api/auth/me` → if no user, **one** silent `POST /api/auth/refresh` → `GET /me` again. |
| **Runtime** | `apiFetch` refreshes on **401** for non-exempt `/api` routes (not on `/me` — boot restore owns that path). |
| **Server** | Refresh rotation + DB row in `base_auth_refresh_tokens`; failed refresh clears cookies (`clearCookies: true`). |

**Do not:**

- Call `/api/auth/me` directly from `checkSession` without `restoreBrowserSession`.
- Remove `/api/auth/me` from reactive refresh **or** add proactive refresh on every page load (both waste rotation or break boot).
- Reintroduce client-side access-token storage.
- Persist username/password in `localStorage` / `sessionStorage`. The login form must let the **browser password manager** save credentials.

**Regression lock:** `src/shared/api/__tests__/authSession.restore.test.ts` · ids `auth.dev.simple-login-preset`, `auth.session.browser-restore` · `.cursor/rules/feature-auth-session.mdc`.

## Session secrets, lockout, and passwords (#327)

- **Session secrets** (access and refresh, at least 32 characters each, different) live in the credential vault. Production needs `APPENDO_CREDENTIAL_MASTER_KEY`. Secrets an older build left in the `security` settings row or in `settings.json` move to the vault at the next start. Without a master key, development keeps them in the `security` row, because its vault key is derived from the access secret. They are never exported or shown.
- **Rotate:** Settings → JWT secrets (`PUT /api/settings/security`). Everyone signs in again.
- **Failed sign-ins** (`base_auth_throttles`): after the configured number of failures the account waits 30 s, then 1, 2, 4 … up to 15 minutes. The wait always ends by itself. `locked` is set and cleared only by an administrator.
- **New passwords:** `assertPasswordPolicy` on every path that sets one: 8+ characters, 12+ for ADMIN and DEVELOPER, at most 72 bytes, not a common password. No composition rule and no expiry. Passwords in use are not checked.
- **Login-as** ends after one hour, cannot be renewed, and carries the real user in the `act` claim.
- **Old logs:** `npx tsx scripts/migrations/log-secrets/redact-log-secrets.ts` counts stored log rows with secrets; `--apply` rewrites them.

## Two-step sign-in and recent sign-in (#327)

- **Second factor:** one authenticator app per user (TOTP, RFC 6238), turned on in the profile. The key lives in the credential vault and is shown once, during setup. Ten recovery codes, stored as hashes, each works once. Setup needs the current password; an unconfirmed setup ends after 10 minutes.
- **Sign-in:** `completeLoginSession` asks for the code, so no path can skip it: password, identity provider, first sign-in after a password reset. The first step gives a challenge (`base_otp_challenges`, purpose `SECOND_FACTOR`, 5 minutes, 5 tries) and an HttpOnly cookie that ties it to the browser, never a session. Wrong codes count in the account's lockout. With an app on, no code is mailed.
- **Recent sign-in:** tokens carry `auth_time`; a refresh does not change it. `requireRecentAuth` answers 403 `REAUTH_REQUIRED` after 10 minutes. `apiFetch` then opens the one `ReauthDialogHost` and sends the request once more. Put it on every new route that gives access away, changes how people sign in, exports the platform or installs code, after the guard that signs the caller in, and add it to `recentAuthRoutes.test.ts`.
- **Never possible** (403 `REAUTH_NOT_POSSIBLE`): login-as sessions, the assistant, outside MCP programs.
- **How to prove it** (`POST /api/auth/reauth`): the code when a second factor is on, otherwise the password. People who sign in only through a provider sign in there again: `/api/auth/oauth/:id/start?reauth=1&return=/path` (OIDC `prompt=login`, `max_age=0`). To turn on a second factor they first set a password through "Forgot password".
- **Scripts:** sign in, then call the route within 10 minutes. A token made by hand with `signAccessToken` has no `auth_time` and is refused.
- **`token_version`:** goes up on a role change, lock, new password and "sign out others". Role-guarded routes compare it with the token (15 s cache per node), answer 401 when it is old, and the client refreshes. A database without the column yet counts as version 0.
- **Lost phone and codes:** Users → Remove two-step sign-in (`DELETE /api/users/:id/second-factor`). For the last administrator, on the server: `appendo-server.sh reset-second-factor <username>` (deployed product) or `appendo-platform reset-second-factor <username> --settings <settings.json>` (installed `@appendo/platform`); both run `dist/reset-second-factor.cjs`, which every build ships. From source: `npm run install:secondfactorreset -- <username>`.
- **Notices:** a change of password, email or second factor is told in the app and by email, whatever the user's notification preferences are. A changed email is also told to the old address.
- **Request bodies** name the code `otpCode`, which the request log masks.

**Regression lock:** `totp.test.ts`, `secondFactor.test.ts`, `recentAuthRoutes.test.ts`, `authSession.reauth.test.ts`, `ReauthDialogHost.test.tsx`

## Browser password manager (login form)

Sign-in is a JSON SPA POST, so Chrome/Safari will not offer “save password” unless the form looks like a real login form:

- `<form method="post" action="/login">` (still `preventDefault` + `/api/auth/login`). Default `method="get"` blocks save.
- Username: `name="username"` `autocomplete="username"` `type="text"` `autoDir={false}`.
- Password: `name="password"` `autocomplete="current-password"` (keep `type="password"` at rest).
- Keep those fields in the DOM through submit (hide, do not unmount, during OTP).
- After successful sign-in, call `storeBrowserLoginCredentials` (`navigator.credentials.store` / `PasswordCredential`) without blocking navigation so Chromium can offer to save. Firefox/Safari use the form markup instead. Do not add an in-page “save password” checkbox.

**ID:** `auth.login.browser-password-manager`  
**Regression lock:** `src/pages/__tests__/Login.test.tsx` · `src/features/auth/__tests__/storeBrowserLoginCredentials.test.ts`
