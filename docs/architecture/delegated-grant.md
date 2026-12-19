# Delegated grant: how a background run acts as its user

Status: **design only**. Decision 6 in [issue #31](https://github.com/mirshahreza/AppEndO-Platform/issues/31) says to design this now and build it in Phase 7, when the first background task needs it. Nothing described here exists in the code yet.

## The problem

An assistant run acts as the signed-in user. When it calls an operation, `resolveDispatchIdentity` (`src/server/services/api-catalog/inProcessDispatch.ts`) takes the access token from the HTTP request that started the run. The operation then goes through the real Express app with that token, so every guard, validator and record-event hook runs as if the user had clicked.

A background run has no request. That covers an agent task run by `agentTaskJobExecutor.ts`, a scheduled action, or a workflow step. Today such a run gets `no_identity` from `run_operation`, and nothing it does can be attributed to a person.

Rejected ways to give it an identity:

- **Keep the user's refresh token.** It lives for days, carries every permission the user has, and cannot be limited to one task.
- **Use a service account.** The run would no longer be limited to what the user may do, and audit would show the service account instead of the person.
- **Skip the guards in process.** This breaks the rule that the assistant never gets more than the user's own click.

## The grant

A **delegated grant** is a record the user creates when they set up the background work. It says what the run may do for them, and until when.

| Field | Meaning |
|---|---|
| `id` | Grant id. |
| `user_id` | The user the run acts for. |
| `subject_kind`, `subject_id` | What the grant is for: `agent_task`, `scheduled_action` or `workflow_step`, and its id. One grant serves one subject. |
| `allowed_operation_ids` | The operations the run may call. This is an explicit list; there are no wildcards. |
| `max_risk` | The highest operation risk allowed: `read`, `write` or `sensitive` (`OPERATION_RISKS`). An operation must pass both this and the list. |
| `pre_approved_operation_ids` | A subset of the allowed operations that may run without asking. Everything else that writes waits for approval (see below). |
| `expires_at` | Required. The default is 30 days and the longest is 90. A recurring task asks the user to renew before it expires. |
| `revoked_at`, `revoked_by` | Set when the grant is revoked. A revoked grant is never used again. |
| `created_at`, `created_via` | `created_via` is `chat` or `ui`. |

Storage: a control-plane table (for example `base_ai_delegated_grants`) behind a domain repository on the Sequelize models, as `data-model.md` requires. Creating, renewing, revoking and every use of a grant are record events (`base_record_events`, `subject_kind` `delegated_grant`). There is no separate history table (AGENTS.md rule 11).

### Who creates it

- Only the user creates a grant. The assistant may *propose* one, for example when the user says "every Monday, send me the overdue invoices". The proposal shows the operations, the risk and the expiry, and the user confirms it in the same approval card the chat already uses. A grant is never created from a tool call alone.
- A grant can never allow managing grants, roles, users, passwords, sign-in, or the API catalog itself. These operations are refused when the grant is created, whatever their risk.
- The user sees their grants in their profile and can revoke any of them at any time.

## At run time

1. **Mint a short-lived token.** When a background run starts, and again when the token is about to expire, the server:
   - loads the grant and checks that it is neither revoked nor expired;
   - loads the user and checks that they are active and not in `mustChangePassword`;
   - loads the user's **current** roles from the database;
   - signs an access token like `signAccessToken` does, with a 5-minute lifetime and an extra claim `dg: <grantId>`.

   The token is kept only in the run's memory. It is never stored, logged or shown to the model.
2. **Dispatch as today.** `resolveDispatchIdentity` gets the minted token from the run instead of from a request. The request still goes through the real Express app, so a role the user has lost since the grant was created takes effect at the next mint, at most 5 minutes later.
3. **Check the grant on every request.** For a token that carries `dg`, the auth middleware checks that the grant is still active, using a cache of a few seconds. A revoked grant stops the run within seconds, even if its token has not expired yet.
4. **Check the grant before every operation.** `operationExecutor` refuses an operation that is not in `allowed_operation_ids` or is above `max_risk`, before anything is dispatched. The model sees this as an ordinary refusal.

## Approval with nobody in the chat

- An operation in `pre_approved_operation_ids` runs without asking.
- Any other write creates an **approval record**: a Workflow Engine work item in the user's Personal Inbox (decision 5). The run is saved and paused, and it resumes when the user answers. With no answer before the item's deadline, the step is refused and the run continues or ends without it.
- **The untrusted-content rule wins over pre-approval** (decision 21). Once the run has read untrusted content, even a pre-approved write needs an approval record, and outbound requests stay closed for the rest of the run. This is the case the rule matters most for: no one is watching a background run.

## Audit

- The run's attribution (`runAttribution.ts`) carries the grant id next to the run id.
- The signed in-process mark (`x-appendo-endo`) adds the grant id. Record events then store actor kind `agent`, `sourceRef agent:<runId>` and the grant, on behalf of `user_id`.
- The API-catalog call log stores the grant id for every call.

## Scope of the first build (Phase 7)

1. The grant table, its repository, and record events for create, renew, revoke and use.
2. Grant proposal and confirmation from chat, and the grant list with revoke in the user's profile.
3. Token minting, the `dg` claim check in the auth middleware, and the grant check in `operationExecutor`.
4. `agentTaskJobExecutor` and scheduled actions run with a grant. A run without a grant keeps today's behavior (`no_identity`).
5. Approval records for writes that are not pre-approved, and pausing and resuming the run.

## Open questions for Phase 7

- Which identity workflow actions run as today, and how a workflow step's grant fits it. The review did not check this; it is its own Phase 7 todo.
- Whether one grant may serve a recurring task across renewals, or each renewal creates a new grant. The default proposed here is to renew the same grant and record the renewal as an event.
