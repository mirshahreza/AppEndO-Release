# API Catalog — Phase 6 follow-up: idempotency keys and call quotas

| Field | Value |
| --- | --- |
| **Status** | `Done` |
| **Issue** | [#582](https://github.com/mirshahreza/AppEndO/issues/582) (follow-up of epic #321) |
| **Builds on** | `specs/api-catalog/phase-6/spec.md` (open decisions 1 and 2), `base_api_call_log`, `base_api_connection_activity` |

## Goal

A change EndO makes through `run_operation`, or a client makes through the outbound proxy, can be retried
safely: it runs once per key. An admin can cap how often each user may run operations or proxy calls.

## Decisions (the two open decisions of the phase-6 spec)

1. **Idempotency storage: a control-plane table, not a call-log window.** `base_api_idempotency_keys`
   (Sequelize, like the other API catalog tables). The call log keeps redacted arguments only and no result,
   so it cannot replay. A unique index on `(user_id, scope, idem_key)` makes the claim atomic.
2. **Quota enforcement point: both.** The executor checks `operation` quotas before approval; the proxy checks
   `proxy` quotas before it sends anything. Quotas are counted from the ledgers that already exist (call log,
   connection activity), so there is no counter table to keep in step. Rules live in `base_api_call_quotas`.

## Idempotency

- `run_operation` takes an optional `idempotencyKey` (8–128 of `A-Z a-z 0-9 . _ : -`). It applies to write and
  sensitive operations; a read ignores it. The proxy takes the same field in its body; it applies to every
  method but `GET`.
- Scope: the operation id (EndO) or `proxy:<connectionId>`. Keys of different users never meet.
- Flow, after visibility, arguments and the quota check:
  1. Key unknown → claim it (`pending`), ask approval, run.
  2. Success (2xx) → store the redacted, capped result (`done`) for **24 hours**.
  3. Not approved, no identity, non-2xx, or an exception → the key is freed, so a retry runs.
  4. Same key and same arguments, `done` → the stored result comes back with `replayed: true`. Nothing runs,
     no approval is asked, and the call log row has outcome `replayed`.
  5. Same key, other arguments (SHA-256 of canonical JSON) → `idempotency_conflict` (proxy: 409).
  6. Same key while `pending` → `idempotency_in_progress` (proxy: 409). A `pending` key older than 15 minutes
     (the approval itself times out after 5) belongs to a call that never finished and is freed.
- Expired keys are removed on lookup and by an hourly sweep.

## Quotas

- A rule: `scopeKind` (`everyone` | `role` | `user`) + `scopeValue` (role name or user id), `target`
  (`operation` | `proxy`), `pattern`, `maxCalls`, `windowSeconds` (up to 31 days), `enabled`.
- `pattern` is `*`, an exact id, or a prefix ending in `.*` (`core.users.*`). For `operation` it matches the
  operation id; for `proxy` the catalog id of the connection.
- A rule counts **each matching user's own calls** in a sliding window: "role EDITOR, 50 per hour" means every
  editor may make 50. Every matching rule must pass. Admins are not exempt.
- Counted: calls that reached the app or the provider (outcome `ok` or `error`). Refusals (including quota
  refusals) and replays do not count.
- Over the limit: `quota_exceeded` with the limit and window in the message (proxy: 429). Nothing runs and no
  approval is asked.
- Admin API (Settings-class, `sensitive` in the catalog): `GET/POST /api/api-catalog/quotas`,
  `PUT/DELETE /api/api-catalog/quotas/:id`. Operations `core.apiCatalog.listQuotas`, `createQuota`,
  `updateQuota`, `deleteQuota`. Rules are cached 10 seconds, like overrides.

## Out of scope

- A Settings screen for quotas (the API and EndO operations exist; the screen is a separate UI task).
- Per-org or per-catalog-owner billing quotas.

## Tests

`src/server/services/api-catalog/__tests__/apiCatalogCallLimits.integration.test.ts` (sqlite, real tables):
replay and conflict, freeing the key on denial and failure, malformed and in-progress keys, expired and stale
keys, role / user / everyone / disabled quotas, and proxy de-duplication plus a proxy quota.
