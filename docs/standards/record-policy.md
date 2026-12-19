# Record Policy

> **Shard:** `record-policy`  
> **Specs:** `specs/record-policy/`

## Capability vs Scope

- **Capability** (`FunctionAccessControl` on each Data API / page): may the principal **call** this function?
- **Scope** (Record Policy Engine): **which rows** may they see or change **after** that call is allowed?

Both required: `can = Capability AND Scope`. Scope never grants a call that Access Control denied. Record scope is not a second API ACL.

## Defaults (PO)

- **Named filters** on the model are a **library only** — nothing applies until a Data API operation defines `recordScopeTree`.
- **No `recordScopeTree` on an operation:** no row scope (Capability + user filters only).
- **`recordScopeTree` on an operation:** AND/OR tree of **filter ids** from that model’s library; enforced on list, get, lookup, update, patch, delete — **not** on create.
- Out-of-scope **get** ⇒ **404**. Out-of-scope **update/patch/delete** ⇒ **affected 0** / not found when merged with scope WHERE.
- **ADMIN** and **DEVELOPER** roles bypass row scope (same bypass family as server-function ACL).
- Predicate value refs resolve from **serverContext** (`user.*`, `role.*`, `roles.*`, `sys.*`, `scope.*`, `app.*`, …) — never `clientContext`.

## Authoring

- Named filters: `workspace/record-policies/` (`RecordPolicyDocument`: `id`, `name`, `predicate`, `enabled`)
- Model sidecar: `workspace/record-policy-bindings/{edgeModelId}.json` — dimension field bindings + `allowedUserAttrKeys` only (no model-wide policy tree)
- Per Data API operation: `recordScopeTree` on `EdgeApiOperation` (filter leaves: `{ kind: 'filter', filterId }`)
- Built-in dimensions: `org`, `geo` — memberships in Prisma `base_scope_*` → `scope.*` in server context

## Studio

- **Record scope filters** dialog on the model: create/edit named predicates (library).
- **Configure Data API → Record scope:** pick filters + AND/OR for this operation only.
- Custom executors must call `applyRecordPolicies` / `compileRecordScopeWhereForOperation` with the same `operation` metadata.
- Explain API: `GET /api/record-policy/explain?edgeModelId=&action=list` (ADMIN, debug)

## Packages

Packages may export/import `record_policies` and `record_policy_bindings` with Edge data export/install. Built-in dimensions are platform-native (not packaged). **Memberships are never packaged** (environment staffing).

## Predicate

Closed AST only — no raw SQL/JS. Ops and refs: see `src/shared/api/contracts/record-policy/`. Value refs resolve from `serverContext` (including app/URL/cookie/settings-backed `app.*` keys when exposed in session).

## Enforcement

Data API executor and package executors merge `policyWhere AND defaultWhere AND userFilter` via `applyRecordPolicies`. Out-of-scope denials emit an optional security log (`RecordPolicy` context).

- The same applies when the assistant runs a Data API: `run_operation` dispatches in process through the managed-function route with the user's own token (Capability, then Scope), never as a service account.
- **Routine** operations run their own SQL, so no scope can be merged in: a routine with a `recordScopeTree` answers 403 to anyone who does not bypass row scope.
- **Caches:** when any enabled GET operation of a definition has a `recordScopeTree`, its GET response cache is per user. The pivot result cache key carries the definition, the operation and, when scope is enforced, the user id (`scopeHash` covers scope memberships only, not `user.*` values). A vertical list-count cache is skipped for scoped lists.

## Hard tenancy

Logical row filtering only — see [`specs/record-policy/05-hard-tenancy.md`](../../specs/record-policy/05-hard-tenancy.md). Deferred share / timed membership / include-leak: [`06-deferred-backlog.md`](../../specs/record-policy/06-deferred-backlog.md).

**IDs:** `platform.record-policy.capability-vs-scope`.
