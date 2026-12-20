# Platform identity for persons — planner reference

Load [`docs/standards/identity-profile.md`](../../../docs/standards/identity-profile.md) before drafting any package that deals with **customers, contacts, members, employees who log in, or any natural person / legal entity**.

## Decision tree

| Question | Answer | Plan must say |
|----------|--------|---------------|
| Can this person log in (now or soon)? | Yes | `base_users` + `base_user_profiles`; package adds **1:1 extension** only for domain-only fields |
| Is this only an anonymous/imported lead with no account? | v2 default: **No separate table** | Create as User (lifecycle Lead) + CRM extension; defer anonymous-only table to explicit backlog item |
| حقیقی vs حقوقی? | Platform | `person_type_code` on `base_user_profiles` (`100.2.1` Individual · `100.2.2` Company) — **never** a second package LOV |
| Individual works at a company? | Platform link | `organization_user_id` on `base_user_profiles` → `base_users.id` of the company user |
| Display name / email / phone? | Platform | Read from user/profile; **do not** duplicate on package tables |
| Create UX | Platform pattern | **Add Individual** / **Add Company** (two toolbar actions); `person_type_code` locked after create |
| Package nav label | Domain | e.g. **Customers** (`crm/customers`) — not a reimplementation of Users list |

## Anti-patterns (reject in plans)

- `crm_parties`, `commerce_contacts`, or any parallel identity directory with `display_name`, `email`, `phone`, `party_kind`, `person_kind`
- Package Base Info category for person vs organization when platform `person_type_code` exists
- Single generic "Create contact" that picks type later without persisting
- Conditional person/org fields invented only in package UI — reuse `isProfileFieldVisibleForPersonType`
- FK named `party_id` to a package contact table when the subject is a login-capable user — use `customer_user_id` → `base_users.id`

## Extension table shape (typical)

```
crm_customers (example)
├── id              PK
├── user_id         UNIQUE → base_users.id
├── lifecycle_stage_code   → Base Info (CRM)
├── source_code            → Base Info (CRM)
├── owner_id               → base_users.id (sales owner)
├── note
└── audit fields
```

Opportunities / tickets / activities reference **`customer_user_id` → `base_users.id`**, not a duplicate identity row.

## Roles

Customers who should access a portal get role **`CUSTOMER`** (or domain-specific role) at user create — state this in the plan when the package creates users.

## CRM v1 lesson (rolled back 2026-08)

`crm_parties` duplicated platform identity and failed the developer-built test. CRM v2 plan: [issue #389](https://github.com/mirshahreza/AppEndO/issues/389).

## Checklist for section-skeleton §6 (domain model)

Before finalizing `## مدل دامنه`:

- [ ] No identity columns on package tables except `user_id` / extension-only CRM fields
- [ ] `person_type_code` documented as platform-owned; not in package Base Info tree
- [ ] Create flow references Users dual-button pattern + extension row + role assignment
- [ ] Deep editor: identity in summary rail from profile projection; domain fields in main
- [ ] Merge/archive semantics defined on **user/customer** records, not a shadow contact table
- [ ] `identity-profile.md` linked in header standards line
