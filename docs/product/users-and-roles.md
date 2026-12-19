# Users and roles

AppEndO separates **who someone is** (user account, profile, sessions) from **what they may do** (roles, function access, record policy). This document explains concepts and studio surfaces; procedures live in [how-to/users/](../how-to/README.md) and [how-to/roles/](../how-to/README.md).

## Users

A **user** is a login principal with:

- Credentials or federated identity (OAuth/OIDC via identity provider packages)
- Profile fields (platform and custom **user attributes**)
- **Roles** (many-to-many)
- Session history and optional lockout state

### Common administrator actions

| Action | When to use |
| --- | --- |
| Create / edit / delete user | Onboarding and offboarding |
| Assign roles | Grant studio and API access |
| Lock / unlock | Temporary suspension |
| Reset password | User locked out of password login |
| Login As | Support reproduction (audited; restricted) |
| Manage user attributes | Extended directory fields |

Audit columns (created/updated by/at) appear on many grids. Personal security actions (change own password, revoke sessions) are documented under [how-to/auth/](../how-to/README.md).

### Individual vs company profiles

Where enabled, identity profiles follow [identity-profile](../standards/identity-profile.md) patterns (Individual/Company). Admin UI varies by installed packages and settings.

## Roles

A **role** bundles:

- **Function access** — Which studio pages and server functions are callable
- Optional **role attributes** — Metadata used in policy or UI
- Links to users

Roles are preferred over per-user grants at scale. Name roles by job function (`DataSteward`, `PackageAdmin`) rather than by person.

### Function access control

Each registered studio **page** and many **server functions** participate in access control. Denied users do not see the sidebar entry or receive `403` on API calls. Fine-grained **record policy** (row-level) is documented in [record-policy](../standards/record-policy.md).

### Login As and elevated access

**Login As** impersonates another user for troubleshooting. Treat it as sensitive: short sessions, clear audit trail, role-gated. If you lack permission, ask a security administrator.

## Security practices

- Enforce strong auth settings (lockout, session lifetime) in [settings-and-security-user.md](./settings-and-security-user.md).
- Prefer OAuth/OIDC for corporate identity when available.
- Revoke sessions on offboarding ([revoke-all-sessions](../how-to/auth/revoke-all-sessions.md)).
- Never share accounts; use roles and Login As under policy.

## Related HowTos

- Users: create, edit, delete, lock, roles, attributes — [how-to/users/](../how-to/README.md)
- Roles: CRUD and attributes — [how-to/roles/](../how-to/README.md)
- Auth (self-service): [how-to/auth/](../how-to/README.md)

Developers: [auth-and-rbac](../standards/dev-auth.md) shard and [../developer/faq-dev.md](../developer/faq-dev.md).