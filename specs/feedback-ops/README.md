# Feedback ops (product backlog on `base_app_feedback`)

Operator-facing notes tied to **surfaces** (route workspace + modal/panel), with execution/delivery lifecycle and role-gated capabilities. Cursor/agent execution from DB is **out of scope** for this spec (future MCP).

## Surfaces

| `surface_kind` | Meaning |
|----------------|---------|
| `route` | Main page workspace (`pageKey` + optional route) |
| `modal` | `CreateEditModalShell` / `FloatingPanelShell` (`surface_key` stable id) |
| `panel` | Floating panel (e.g. feedback submit) |

`metadata_json` keeps viewport/overlay; columns `surface_kind`, `surface_key` power filters.

## Lifecycle

**`review_decision`:** `PENDING` → `APPROVED` \| `REJECTED` \| `DEFERRED` (reject requires staff note).

**`delivery_phase`:** `NOT_STARTED` → `IN_IMPLEMENTATION` → `SHIPPED` → `ACCEPTED` \| `REWORK`.

Legacy `status` (NEW, TRIAGED, …) stays for inbox compatibility; lifecycle drives backlog views.

## Roles (settings-configurable)

| Capability | Default roles |
|------------|----------------|
| Submit | authenticated (optional allow-list) |
| Inbox / triage | `ADMIN`, `PRODUCT_BACKLOG` |
| Approve execution | `ADMIN`, `PRODUCT_BACKLOG` |
| Delivery (implement/ship) | `ADMIN`, `DEVELOPER` |
| Accept / rework QA | `ADMIN`, `PRODUCT_BACKLOG` |

`ADMIN` always has all capabilities when feedback is enabled.

## UI

- **Page body toolbar:** write + “notes for this surface” (primary entry on routes).
- **Window chrome:** same entry on modals (default on standard shells).
- **Feedback Inbox:** extended filters + lifecycle actions on detail.

## Audit

Lifecycle changes emit `base_record_events` with `subject_kind=base_app_feedback`.