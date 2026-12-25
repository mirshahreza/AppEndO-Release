# Implementation Plan: strong-auth

| Field | Value |
| --- | --- |
| **Spec reference** | `specs/strong-auth/spec.md` |
| **Status** | `Implemented` (browser check and SQL Server run open) |

## Server

| Part | Place |
| --- | --- |
| Tables `base_user_totp`, `base_user_recovery_codes`, column `base_users.token_version` | schema change shipped with the login wave |
| TOTP maths | `src/server/services/auth/totp.ts` (pure) |
| Enrol, confirm, verify, disable, recovery | `src/server/services/auth/totp.service.ts`, `src/server/domain/auth/userTotpRepository.ts` |
| Recent sign-in | `src/server/middleware/requireRecentAuth.ts`, `POST /api/auth/reauth` |
| Sign-in challenge | `completeLoginSession` in `src/server/services/auth/loginSession.service.ts`, so every path passes it |
| Token version | `src/server/domain/users/userTokenVersion.ts`, compared in `requireRole`, `requireAdminOrDeveloper` and `createBuiltInRouteGuard` (not in `verifyAccessToken`, which stays free of the database) |
| Admin and command-line reset | `src/server/services/users/userSecondFactor.service.ts`, `scripts/admin-reset-second-factor.ts` |
| Notices | `src/server/services/auth/accountChangeNotice.service.ts` over the existing notification service, plus email when the channel is on |

Login challenge: reuse the OTP challenge table and flow with a new purpose, so throttling and attempt caps are shared. The challenge is bound to the browser by an HttpOnly cookie.

Turning the second factor off and making new recovery codes ask for the code (and password) in the request itself. That is already a fresh proof, so `requireRecentAuth` is not added there: a code works once, and asking twice would fail.

`POST /api/users/:id/reset-password` is not marked: it sets a random password nobody learns. `POST /api/users` is marked only when roles are given, `PUT /api/data-sources/:id` for everything but the name.

## Client

- Second factor dialog, opened from the profile drawer and My links (Base Components only, en/fa/ar keys).
- Code step on the sign-in page, next to the existing OTP step.
- One `ReauthDialog` driven by the shared API client on `REAUTH_REQUIRED`, mounted once in `App.tsx`.

## Tests

RFC 6238 vectors, replay of a used step, recovery code reuse, OAuth path with TOTP on, stale `auth_time`, impersonated session refused, token version after a role change.
