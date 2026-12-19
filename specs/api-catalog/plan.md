# API Catalog for EndO — Phase 1 Implementation Plan

## Metadata

| Field | Value |
| --- | --- |
| **Feature slug** | `api-catalog` |
| **Spec reference** | `specs/api-catalog/spec.md` (Approved 2026-12-10) |
| **Status** | `Approved` |
| **Created** | 2026-12-10 |
| **Planner** | AI Agent |
| **Issue** | [#321](https://github.com/mirshahreza/AppEndO/issues/321) |

---

## Plan Summary

Build an in-memory **operation registry** in the server core, fed by a **description contract** declared next to routes (Phase 1: users, roles, and a content package's items). EndO gets two tools, `find_operations` and `run_operation`, which replace `list_openapi_routes` and `call_api`. `run_operation` validates arguments, applies the risk policy through the existing approval broker, and **injects the request into the real Express app in-process with the run's own access-token cookie**, so every guard that protects the browser protects EndO. Three Sequelize control-plane tables hold the catalog switch, admin overrides and the call log; a new Settings section edits them. A CI guard and a baseline make every new route describe itself.

Key decisions (all from #321 / the spec): core only, EndO only, no new vault, in-process dispatch, users/roles/settings become `sensitive`, `call_api` removed.

---

## Backend Architecture

### 1. Description contract

**Shared types** — `src/shared/api/contracts/api-catalog/types.ts`:

```ts
type OperationRisk = 'read' | 'write' | 'sensitive';
type OperationTag = 'idempotent' | 'destructive' | 'open-world';

type OperationDescription = {
  id: string;                 // '<catalog>.<area>.<action>', e.g. 'core.users.create'
  route: { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string }; // full path, Express params
  summary: string;            // English, one sentence
  purpose: string;            // English, when to use it
  titleKey: string;           // translation key for the approval card / Settings list
  examplesKey: string;        // translation key: newline-separated example prompts (en/fa/ar)
  input: JsonSchemaObject;    // path params, query and body, each field described
  output?: { fields: Array<{ name: string; description: string }> };
  risk: OperationRisk;
  tags?: OperationTag[];
  lookupFor?: string;         // entity this operation finds by name/title (e.g. 'user', 'content-item')
  fixedArgs?: Record<string, unknown>; // semantic operations: values the operation always sends
  secretFields?: string[];    // extra fields to redact (R9)
};
```

**Where descriptions live** — one module per area, next to its routes, registered when the routes mount:

- `src/server/routes/users.routes.descriptions.ts` → users and roles operations (US-3).
- Content operations (US-4) ship with the content package, over its own Data API routes; the platform tree no longer holds them.
- `describeOperations(descriptions)` in `src/server/services/api-catalog/operationRegistry.ts` adds them to the registry.

Not attaching metadata to Express layers keeps the contract independent of Express internals and testable on its own.

**Semantic operations (R8)** — e.g. `content.item.unpublish` = `PUT <content update path>` with `fixedArgs: { status_code: <unpublished status> }`, input `{ id }`. Publish also sets `published_at` through the same update, the way the package editor does it; the exact status codes are read from the package seed.

**Create user (spec Q1)** — `core.users.create` is a composite operation: `POST /api/users` with a server-generated random password (never in the input schema), then `POST /api/users/:id/reset-password` (existing `adminResetPassword`: new random password, must-change, sessions revoked, notification queued). Both go through in-process dispatch; the registry runs the second step only if the first returns 2xx.

### 2. Operation registry

`src/server/services/api-catalog/operationRegistry.ts`

- Holds `OperationDescription`s by id; rejects duplicate ids and duplicate method+path at registration (boot fails loudly).
- `listVisible(principal)` → operations that are: in an attached catalog, not disabled by override, not on the forbidden list (R4), and allowed for the principal by Function Access Control on the route (same check `openApiSpecService.listAccessibleRoutesForPrincipal` uses).
- Effective risk = max(contract risk, override risk) (R3, AC-5.4).
- Forbidden list (R4) moves from `CORE_SURFACE_PATTERN` in `openapiTools.ts` to `src/server/services/api-catalog/forbiddenSurfaces.ts`, **without** `users`, `roles`, `settings`, `platform-settings`; everything else stays. Users/roles/settings operations carry `risk: 'sensitive'` in their contract.

### 3. Search — `find_operations`

`src/server/services/api-catalog/operationSearch.ts`

- BM25 over: summary, purpose, translated title and examples for the user's culture plus English. Reuse the tokenizer and BM25 scoring from `src/core/ai/tools/native/codeChunkIndex.ts` (camelCase split, lowercase); add Persian/Arabic normalization (ی/ي, ک/ك, ZWNJ, diacritics).
- Returns ≤ 15 (R7) from `listVisible(principal)` only: id, title, summary, risk, input schema, `lookupFor`.
- Index rebuilt when the registry or overrides change; small (hundreds of rows), so in memory.

### 4. Executor — `run_operation`

`src/server/services/api-catalog/operationExecutor.ts`

Steps, all logged (step 7):

1. Look up the operation; re-check visibility for the principal (R2). Refused → `refused`.
2. Validate args against `input` with Ajv (`ajv` 8 is already a dependency) (R5).
3. Effective risk `write`/`sensitive` → `requestEndoApproval({ kind: 'api', subject: t(titleKey), detail: redactedArgs })`. `sensitive` never offers "always allow" — the current card has no such option, and Phase 1 does not add one.
4. Build the request: method, path with params filled, query, body (`fixedArgs` merged last, so the model cannot override them).
5. **In-process dispatch** — `injectRequest(app, { method, url, headers, body })` in `src/server/services/api-catalog/inProcessDispatch.ts`:
   - Uses [`light-my-request`](https://github.com/fastify/light-my-request) (MIT, maintained by Fastify) to create a real `IncomingMessage`/`ServerResponse` pair and run it through the Express app returned by `createApp()` (`src/server/app.ts`). **New dependency — owner approval asked in this plan.** Alternative if declined: a hand-written injector on `node:http` primitives (more code to own).
   - Headers: `Cookie: <ACCESS_COOKIE_NAME>=<run's access token>`, `Content-Type: application/json`, `X-EndO-Operation: <id>`, and the original client IP header the logs use. The token is the one on the `POST /api/ai/agent/run` request, captured in the controller and passed to tools in `ToolExecutionContext.actorAccessToken` (new field, server-side only; never serialized to the model, the trace or the stream).
   - Every middleware runs: auth, API exposure guard, built-in route guards (`createBuiltInRouteGuard('ADMIN')` for users/roles), Function Access Control, Record Policy, rate limits, HTTP logging.
   - Token expired mid-run → 401 → EndO tells the user to retry (the browser refreshes the cookie). No new token is minted (no elevation, R1).
6. Result → tool result frame (R6): `{ operationId, statusCode, body }`, body truncated at 20,000 chars with `truncated: true`.
7. Call log row (§6).

### 5. EndO tools

- New: `src/server/services/ai/mcp/builtin/apiCatalogTools.ts` with `find_operations` and `run_operation`, registered in `openapiPack.ts` in place of `list_openapi_routes` and `call_api`.
- Removed (R10): `list_openapi_routes`, `call_api`, `executeCallApi`, `isEndoApiCallForbidden`, `configureEndoCallApiDbQuery` and their wiring. `get_openapi_spec` stays (developer use; read-only).
- `ToolRegistry.ts`: `ASK_BLOCKED_TOOL_NAMES` replaces `call_api` with `run_operation` (Agent mode only, as today); `find_operations` allowed in Ask mode.
- Capability packs (`src/shared/api/contracts/ai/capabilityPacks.ts`) updated to the new names.
- Prompt guidance for EndO (contextAssembly): find before run; use `lookupFor` operations to resolve names/titles; ask when several match; never invent ids.

### 6. Tables (control plane, Sequelize)

Models under `src/server/domain/api-catalog/`, following `credentialVaultSequelizeModel.ts` (define + `ensure…Table`), listed in `src/config/controlPlaneSchemaOwnership.ts`, and added to the schema baseline (`changes/baseline/`, checked by `scripts/schema/sqlserver-baseline.ts check` in ci:local step 5).

```text
base_api_catalogs
  id               varchar(64)  PK        -- 'core'
  slug             varchar(64)  unique
  title_key        varchar(200)
  owner_kind       varchar(16)            -- system | org | personal
  source_kind      varchar(16)            -- internal | openapi | mcp
  package_id       varchar(128) null
  attached         bit          not null default 1
  access_control   nvarchar(max) null     -- Function Access Control JSON
  created_at, created_by, updated_at, updated_by

base_api_operation_overrides
  operation_id     varchar(200) PK
  disabled         bit          not null default 0
  risk             varchar(16)  null      -- only stricter than the contract
  created_at, created_by, updated_at, updated_by

base_api_call_log
  id               varchar(36)  PK
  user_id          int          not null
  chat_session_id  varchar(64)  null
  operation_id     varchar(200) not null
  args_redacted    nvarchar(max) null
  approval         varchar(16)  not null  -- none | approved | denied | timeout
  outcome          varchar(16)  not null  -- ok | refused | error
  status_code      int          null
  duration_ms      int          null
  created_at       datetime2    not null
  index (created_at), index (user_id, created_at), index (operation_id, created_at)
```

Seed: the `core` catalog row (`system`, `internal`, attached). Master switch: a platform setting key `apiCatalog.enabled` (default on) in the existing platform settings store.

Audit of attach/detach/override changes (AC-5.5): `created_by`/`updated_by` plus an auth-audit style event through the existing platform settings audit path (not `base_record_events`; not record-scoped).

### 7. Admin API

`src/server/routes/api-catalog.routes.ts` → controller → `apiCatalog.service.ts`; every handler `asyncHandler`; Zod on bodies; mounted behind the ADMIN built-in route guard. Each route also carries its own description contract (it is a `settings`-class surface → `sensitive`, so EndO can manage it only with approval).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/api-catalog/settings` | Master switch, catalogs (attached), counts |
| PUT | `/api/api-catalog/settings` | Master switch |
| PATCH | `/api/api-catalog/catalogs/:id/attached` | Attach / detach (built-in included) |
| GET | `/api/api-catalog/operations` | Operations with contract risk, effective risk, override, coverage flag |
| PUT | `/api/api-catalog/operations/:id/override` | `{ disabled, risk }`; 400 if risk is looser than the contract |
| GET | `/api/api-catalog/call-log` | Paged, filter by user / operation / outcome / date |

### Error Mapping

| Condition | Where | Result |
| --- | --- | --- |
| Not visible / forbidden / no access | `run_operation` | tool result `refused` + reason code; no card |
| Invalid args | `run_operation` | tool result `invalid_arguments` + Ajv messages; no card |
| Denied / timeout | `run_operation` | `approval_required` (current wording) |
| Route 4xx/5xx | `run_operation` | `ok: false`, `statusCode`, body |
| Override looser than contract | `PUT …/override` | 400 |

---

## Frontend Architecture

### Settings section

- New section id `api-catalog` in `src/shared/api/contracts/settings/scopes.ts`, platform scope, placed next to `ai-models` / `mcp-servers`; icon and semantics in `settingsSectionIcons.tsx` / `settingsSectionSemantics.ts`.
- Component `src/features/settings/components/apiCatalog/ApiCatalogSettingsSection.tsx`:
  - Master switch and built-in catalog attach switch (`UiSwitch` from Base Components).
  - Operations grid per `ui-grid.md`: title, id, area, contract risk, effective risk, override (off toggle + stricter-risk select), "described" flag.
  - Call log tab: paged grid, filters per `ui-toolbar.md`.
- Queries: `src/shared/api/queries/apiCatalog.ts` (TanStack Query), contracts from `src/shared/api/contracts/api-catalog/`.
- All text via translation keys in `culture-packs/us/bundle.ts` and `{ir,iq}/locale-extensions-*.json`; `npm run codegen:culture-bundles`.

### Approval card

The existing EndO approval card shows `subject` and `detail`; `run_operation` passes the translated title and redacted args, so no card component change is required. The risk label (`sensitive`) is added to the event's `detail` line.

### FSD Boundary Checklist

- [ ] Settings section stays inside `features/settings`; no cross-feature imports
- [ ] UI from Base Components / `shared/ui` only
- [ ] API via `shared/api/queries` only
- [ ] Query errors via `QueryErrorPanel`

---

## Description contract enforcement

- `scripts/ci/apiCatalogCoverage.ts`: joins `apiInventory.ts`'s route list with the registry's described routes; writes `docs/standards/api-catalog-coverage.md` (`--write`) and prints totals.
- `scripts/ci/api-catalog-undescribed-baseline.txt`: number of undescribed routes after Phase 1.
- Guard test `scripts/ci/__tests__/apiCatalogCoverage.test.ts` (runs in `test:ci:guards`): fails if undescribed > baseline, or if a description points to a route that does not exist, or if a described route's id or path is duplicated.

---

## Security Considerations

- **No elevation:** the dispatch uses the run's own access token; no token minting, no service account; locked or demoted users fail at the real middleware.
- **Token handling:** `actorAccessToken` is server-side only; excluded from traces (`redactHttpRequestArgsForTrace` pattern), stream events, logs and the model context; test asserts it never appears in serialized tool results or traces.
- **Model cannot approve:** unchanged broker; only the run's user resolves a card.
- **Fixed args win:** semantic operations merge `fixedArgs` after model args.
- **Password never in chat:** `core.users.create` has no password field; the generated password is never returned (the reset response has no password).
- **Redaction (R9)** before writing `args_redacted` and before the card's `detail`.
- **Prompt injection:** tool result is data; EndO system prompt already treats tool output as untrusted — add an explicit line for `run_operation` results.
- **Forbidden surfaces (R4)** enforced in the registry and again in the executor (defense in depth).

| Threat | Mitigation |
| --- | --- |
| Model calls an admin API for a non-admin user | Not visible; executor re-check; real route guard returns 403 |
| Model tampers with semantic operation | `fixedArgs` merged last |
| Token leak through logs/trace | Field never serialized; test |
| Detach bypass | `listVisible` and executor both read `attached` |
| Looser override | Settings API rejects; registry takes max |

---

## Testing Plan

| Test | Type | Location |
| --- | --- | --- |
| Registry: duplicates, visibility, forbidden, effective risk | Unit | `src/server/services/api-catalog/__tests__/operationRegistry.test.ts` |
| Search: ≤ 15, visible only, Persian normalization | Unit | `…/__tests__/operationSearch.test.ts` |
| Executor: validation, approval paths, fixedArgs, redaction, log row | Unit | `…/__tests__/operationExecutor.test.ts` |
| In-process dispatch: guards run (401 without cookie, 403 non-admin, 200 admin) | Integration | `…/__tests__/inProcessDispatch.test.ts` |
| Token never serialized | Unit | `…/__tests__/actorAccessTokenRedaction.test.ts` |
| Tools wiring, `call_api` gone | Unit | `src/server/services/ai/mcp/builtin/__tests__/apiCatalogTools.test.ts` |
| Admin API + override rule | Unit | `src/server/services/__tests__/apiCatalog.service.test.ts` |
| Coverage guard | Guard | `scripts/ci/__tests__/apiCatalogCoverage.test.ts` |
| Settings section | Component | `src/features/settings/components/apiCatalog/__tests__/` |
| End to end: admin creates user, non-admin refused, content unpublish by title, detach/attach | SQL Server e2e | added to `scripts/ci/mssql-product-e2e.ts` (approval resolved by the test as the run's user) |

---

## Rollout & Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| In-process injection misses a middleware the browser path has | Med | High | Inject into the same `createApp()` instance; integration test asserts each guard |
| Run outlives the access token | Med | Low | 401 → clear retry message |
| `light-my-request` not approved | Low | Med | Hand-written injector |
| Removing `call_api` breaks a caller | Low | Med | Grep + tests; greenfield rule forbids keeping it |
| Content status codes differ per install | Low | Med | Read from the package seed; test against seeded DB |
| Schema baseline drift | Med | Low | Update `changes/baseline` in the same PR; ci:local step 5 checks |

Phase 1 ships in one PR (one chat, one PR), with `npm run ci:local` green and a browser check of the Settings section and an EndO run.

---

## Open Question

- [x] P1: Add `light-my-request` as a runtime dependency for in-process dispatch. **Approved.**

---

## Approval

| Role | Name | Date | Status |
| --- | --- | --- | --- |
| Product Owner | Operator | 2026-12-10 | `Approved` |

**Agent instruction:** Do not proceed to `tasks.md` or code until Status is `Approved`.
