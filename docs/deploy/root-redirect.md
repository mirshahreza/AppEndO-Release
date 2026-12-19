# Site root redirect

Each deploy can choose where `GET /` goes. Leave the setting unset and `/` keeps the built-in home (the client sends people to the default portal, or to login when they are signed out).

The server answers with **302**. It reads the setting on each request, so changing it does not need a new client build. Restart the process after an environment-file change so the process sees the new value. A secrets-file change is picked up on the next request to `/`.

## Setting

Use one of these. The first one that is set wins. A value that is set but not a same-origin path is ignored, and the next source is not used.

| Priority | Where | Name |
| --- | --- | --- |
| 1 | Process environment | `APPENDO_ROOT_REDIRECT` |
| 2 | File from `APPENDO_DEPLOY_SECRETS_FILE` | `APPENDO_ROOT_REDIRECT` in an env file, or `rootRedirect` in JSON |
| 3 | Admin Settings → Node identity, stored in `settings.json` `runtime.rootRedirect` | Site root |

Allowed values are same-origin paths such as `/iq/private-vertical`. Absolute URLs, protocol-relative paths (`//host`), and paths under `/api`, `/install`, `/assets`, `/health`, or `/login` are rejected. That blocks open redirects.

## Who is sent where

- Signed-in visitor: `302` to the path.
- Signed-out visitor: `302` to `/login?return=<path>`. After login they land on that path.
- The redirect runs only for `GET` and `HEAD` of exactly `/`, and only after install is complete.
- `/api` (including `/api/health` and `/api/ready`), `/install`, and `/assets/...` are never redirected.

## private-vertical server

On `159.89.104.22`, the app lives in `/opt/private-vertical` and `private-vertical.service` loads `/opt/private-vertical/app.env`.

```bash
# /opt/private-vertical/app.env
APPENDO_ROOT_REDIRECT=/iq/private-vertical
```

```bash
sudo systemctl restart private-vertical
```

The same path can sit in the JSON secrets file instead:

```json
{
  "rootRedirect": "/iq/private-vertical"
}
```

This code has to be in the build that is already running. After that build is on the server, pointing `/` at `/iq/private-vertical` is config plus a service restart. It does not need another package build.
