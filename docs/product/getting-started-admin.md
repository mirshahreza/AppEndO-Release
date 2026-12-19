# Getting started for administrators

This guide orients a **platform administrator** after install: first login, studio navigation, profile, and where to go next. For click-by-click tasks, use the [HowTo catalog](../how-to/README.md).

## Prerequisites

- AppEndO is installed and reachable (install wizard completed or development seed applied).
- You have an account with **administrator** access (studio sidebar visible after login).
- Desktop browser recommended for full studio tooling (some designers are desktop-oriented).

## First login

1. Open your instance URL (development default often `http://localhost:3000` or your configured `PORT`).
2. Sign in with the admin credentials created during setup.
3. Wait for the studio shell to load (boot may call `/api/ready` on cold start).

If login fails, check auth settings (registration disabled, lockout, or identity provider-only mode). See [settings-and-security-user.md](./settings-and-security-user.md) and HowTos under [how-to/auth/](../how-to/README.md).

## Studio layout

| Area | Purpose |
| --- | --- |
| **Sidebar** | Primary navigation: users, data, development, packages, operations, settings |
| **Header** | Context actions, AI panel toggle, profile entry |
| **Main canvas** | Grids, designers, dashboards |
| **Profile drawer** | Your account, password, sessions, culture |

[screenshot: studio-home-sidebar-header]

### Home dashboard

Studio **Home** aggregates shortcuts, system health hints, and inbox-style widgets (e.g. feedback). Pin frequently used pages to Home for faster access (see dashboard HowTos in [how-to/chat-history/](../how-to/README.md)).

### AI panel

Open the **AI panel** from the header to use AppEndO Agent in **Ask**, **Plan**, or **Agent** mode. Administrators configure models and MCP in Settings before operators rely on Agent mode for writes. Overview: [ai-assistant-user.md](./ai-assistant-user.md).

## Essential first-week tasks

| Goal | Product guide | HowTo examples |
| --- | --- | --- |
| Create operators and roles | [users-and-roles.md](./users-and-roles.md) | [create-user](../how-to/users/create-user.md), [create-role](../how-to/roles/create-role.md) |
| Connect business databases | [data-sources.md](./data-sources.md) | [create-data-source](../how-to/data-sources/create-data-source.md) |
| Review HTTP APIs | [server-functions-user.md](./server-functions-user.md) | [view-aggregated-api-docs](../how-to/server-functions/view-aggregated-api-docs.md) |
| Install a package | [plugins-user.md](./plugins-user.md) | [upload-install-plugin](../how-to/plugins/upload-install-plugin.md) |
| Tune auth and logging | [settings-and-security-user.md](./settings-and-security-user.md) | [configure-auth-security-settings](../how-to/settings/configure-auth-security-settings.md) |

## Culture and portals

End-user URLs are **culture-aware**. Administrators define **platform portals** and **navigations** separately from studio routes. Product concepts: [overview.md](./overview.md) § Studio vs portals. Procedures: [how-to/platform-portals/](../how-to/README.md).

## Access troubleshooting

If a menu item is missing, you likely lack **function access** for that page. Contact another administrator to adjust roles or use Access Assistant (studio tools) if enabled. Do not share admin credentials.

## Next steps

- Full feature map: [feature-list.md](./feature-list.md)
- FAQ: [faq-user.md](./faq-user.md)
- Developers joining the same instance: [../developer/getting-started.md](../developer/getting-started.md)