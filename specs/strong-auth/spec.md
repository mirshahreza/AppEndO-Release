# Feature Specification: second factor and recent sign-in

| Field | Value |
| --- | --- |
| **Feature slug** | `strong-auth` |
| **Source** | Issue #327, wave 10 (M1 to M4) |
| **Status** | `In Progress`. The owner asked on 2026-12-25 to carry issue #327 to the end; the defaults below are the issue's proposals and are marked *assumed* |
| **Created** | 2026-12-25 |
| **Constitution version** | 1.0.0 |

## Feature Goal

A stolen password or a stolen session must not be enough to take over the platform.

### Success Criteria

- [ ] A user can turn on an authenticator app (TOTP) from their profile and gets ten one-time recovery codes.
- [ ] A user with TOTP cannot sign in with the password alone, on any sign-in path, including password reset and OAuth.
- [ ] Dangerous admin actions ask for the password (and the code, when TOTP is on) if the last full sign-in is older than 10 minutes.
- [ ] Losing a role or being locked takes effect on the next request to an admin route, not after 15 minutes.
- [ ] The user gets a notice when the password, email or second factor changes.

### Out of Scope

- WebAuthn and passkeys (next step).
- Making TOTP mandatory (*assumed*: optional in the first release; owner decision 4).
- "Remember this device" (it weakens the second factor).

## User Stories

### US-1: turn on the second factor (Must Have)

- [ ] AC-1.1: enrolling needs the current password. The page shows a QR code and the key as text.
- [ ] AC-1.2: TOTP is active only after one correct code. An unconfirmed key expires after 10 minutes.
- [ ] AC-1.3: recovery codes are shown once and stored hashed. Each works once. New codes replace the old set.
- [ ] AC-1.4: turning it off needs the password and a code.

### US-2: sign in with a code (Must Have)

- [ ] AC-2.1: after a correct password the server returns a challenge, no session.
- [ ] AC-2.2: a code works in its 30 s step and one step either side, once only (the last used step is stored).
- [ ] AC-2.3: wrong codes count in the account throttle bucket and are capped per challenge.
- [ ] AC-2.4: OAuth sign-in and login after a password reset ask for the code too.

### US-3: confirm it is you (Must Have)

- [ ] AC-3.1: `auth_time` is set at a full sign-in and carried unchanged through refresh.
- [ ] AC-3.2: routes marked `requireRecentAuth` answer 403 with `code: "REAUTH_REQUIRED"` when `auth_time` is older than 10 minutes. The client shows one shared dialog, then repeats the request once.
- [ ] AC-3.3: an impersonated session can never pass `requireRecentAuth`.

### US-4: an admin helps a locked-out user (Should Have)

- [ ] AC-4.1: an admin can reset a user's second factor, with recent sign-in. The event is recorded and the user is told.
- [ ] AC-4.2: an operator with server access can reset the last admin's second factor from the command line.

## Business Logic

- TOTP per RFC 6238: SHA-1, 6 digits, 30 s, 160-bit random key. No new dependency; `node:crypto` is enough.
- The key is encrypted with the platform vault. It is never returned after enrolment and never logged.
- Routes behind `requireRecentAuth`: role changes, admin password change, user lock, login-as, identity providers, security settings, platform export and import, data source credentials, package and library install, turning TOTP off.
- API keys and MCP clients have no `auth_time`, so they cannot call those routes.
- `token_version` on the user row goes into the access token. Admin routes compare it with a short (15 s) cache. It goes up on role change, lock, password change and "end all sessions".

## My ownership

`owned`: a user's second factor and recovery codes are personal and never shared (*assumed*).

## Security notes

ASVS 5.0: 6.3.3, 6.3.7, 6.5.x, 7.5.1, 7.5.3, 8.3.2.
