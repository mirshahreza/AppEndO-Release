# HTTP / reverse-proxy production notes

Use this when AppEndO runs on plain HTTP (for example `http://159.89.104.22:22223`) or behind a TLS-terminating proxy.

## Auth session cookies (`APPENDO_COOKIE_SECURE`)

Access and refresh tokens are HttpOnly cookies with `SameSite=Lax`. The `Secure` attribute follows **`APPENDO_COOKIE_SECURE`**:

| Value | Behavior |
| --- | --- |
| `auto` (default) | `Secure` only when the request is HTTPS: `req.secure`, or `X-Forwarded-Proto: https` when Express **trust proxy** is enabled. |
| `true` | Always `Secure` (browsers will not store cookies on plain HTTP). |
| `false` | Never `Secure` (use only on trusted HTTP lab networks). |

Set on the process environment, for example:

```bash
export APPENDO_COOKIE_SECURE=auto
```

When TLS terminates at nginx or another proxy, enable trust proxy on the Node app **and** forward proto, for example:

```nginx
proxy_set_header X-Forwarded-Proto $scheme;
```

Express: `app.set('trust proxy', 1)` (or your platform’s equivalent).

Login, refresh, logout, and OAuth callback all use the same cookie builder, so set/clear options stay aligned.

## Install API in production (`GET /api/install/status`)

The browser install wizard (`POST /api/install/*`) stays **blocked** in production unless `APPENDO_ALLOW_HTTP_INSTALL=1` or `APPENDO_LOCAL_PROD_PUBLISH=1`.

**`GET /api/install/status`** is always available so the login page and `InstallGate` can read whether setup is complete. In production that response is **sanitized**: it returns `success`, `apiVersion`, and `install.pending` / `install.completed` only — no database host, SMTP draft, or other secrets.

For first-time server setup in production, use `npm run deploy:bootstrap` (see [private-vertical-github-pull.md](./private-vertical-github-pull.md)).