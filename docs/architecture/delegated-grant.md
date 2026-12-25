# Delegated grant: how a background run acts as its user

Status (issue [#243](https://github.com/mirshahreza/AppEndO-Platform/issues/243), decision 6 in #31): **built** for background tasks: the grant, its token, the check before every operation, the proposal card, the user's list and pre-approval. Grants of scheduled work ([scheduled-actions.md](./scheduled-actions.md)) and of workflow steps ([workflow-agent-step.md](./workflow-agent-step.md)) are built too. A background task without a grant is refused (`no_identity`).

## The problem

An assistant run in a chat acts as the signed-in user: `resolveDispatchIdentity` takes the access token of the request that started the run, and every operation goes through the real Express app with it. A background run has no request.

Rejected ways to give it an identity:

- **Keep the user's refresh token.** It lives for days, carries every permission the user has, and cannot be limited to one task.
- **Use a service account.** The run would no longer be limited to what the user may do, and audit would show the service account instead of the person.
- **Skip the guards in process.** This breaks the rule that the assistant never gets more than the user's own click.

## The grant

`base_ai_delegated_grants` (`changes/0031`), "My" level `owned`. The one write path is `src/server/services/ai/delegatedGrants.service.ts`.

| Field | Meaning |
|---|---|
| `grant_key` | The id the outside sees. |
| `owner_user_id` | The user the run acts for, from their session; never from input. Deleting the user deletes the grant. |
| `subject_kind`, `subject_id` | One piece of work: `agent_task` (the task id), `scheduled_action` or `workflow_step`. |
| `agent_key`, `skill_id`, `skill_version` | For which agent and skill. |
| `operations` | The exact list, each with the contract it was allowed at. No wildcards. |
| `max_risk` | `read` or `write`. |
| `expires_at` | 30 days by default, 90 at most. Renewing continues the same grant. |
| `revoked_at`, `revoked_by_user_id`, `last_used_at` | End and last use. |

**What may be delegated** is a list of what is allowed (`isGrantableOperation`): operations of installed packages and runtime APIs, and the user's own core areas (`PRODUCT_AUDIENCE_CORE_OPERATION_AREAS`). A `sensitive` operation is never delegated, nor is any other part of the core: users, roles, passwords, settings, packages, the catalog, grants.

## At run time

Before **every** operation `operationExecutor` opens the grant of the run (`openCurrentRunGrant`):

1. The grant is read from the database: not revoked, not expired, made by this run's user.
2. The user is read: active, and not required to change their password.
3. Their **current** roles are the caller. A role lost since the grant was made is gone from the next operation on.
4. The operation is checked against the list, the risk and the saved contract. A breaking change stops it; the user must allow it again.
5. A token for this one operation is signed: 60 seconds, claim `dg: <grant>` (`signDelegatedAccessToken`). The request goes through the real Express app, where every guard runs.

Rules that follow:

- **A leaked token opens nothing.** A `dg` token counts only on a request that carries this process's signed mark (`x-appendo-endo`) for the same grant; anything else is 401. Every place that verifies an access token calls `isAccessTokenForRequest` (`auth.middleware.ts`, `packages.controller.ts`). A new one must too.
- **A run with a grant always uses the grant,** even when a request of the user is around, so an approval never widens the run.
- **The grant covers operations only.** No other tool of the run gets the user's access from it.
- **Search shows the same thing.** `find_operations` and `find_skills` return only what the grant covers.
- **A task whose grant ended does not start or go on.** The run ends as failed, with the reason.
- **Revoking stops waiting runs.** A run of that grant that waits for an approval is stopped and its Inbox items are closed.

Approval in a background task is described in `docs/standards/ai-mcp.md` §Approval in a background task. An approved write is still checked against the grant when it runs.

## Audit

- Create, renew, revoke and every refusal are record events of the grant (`subject_kind` `base_ai_delegated_grants`). A refusal names the operation and the reason, never the arguments.
- Uses are rows of the API call log, with `grant_id` (`changes/0032`). They are not written twice.
- The run's `created` event, its attribution (`RunAttribution.grantId`), the signed mark and the HTTP log carry the grant. Record events made by the operation keep actor kind `agent` and `sourceRef agent:<runId>`, on behalf of the user.

## How a grant is made

The assistant only proposes. `propose_background_task` (`backgroundTaskTools.ts`) checks the operations and sends a `grant_proposal` event; the chat shows it as a card (`GrantProposalCard`) with the whole job, every operation, its fixed values and the end. **Allow and start** calls `POST /api/ai/my-grants`, which checks everything again as the signed-in user, saves the grant and adds the job (`grantedTasks.service.ts`). The proposal id becomes the task id, so one card starts one task. That route refuses any request of the assistant and is not an operation.

The assistant wrote those instructions, so what its chat had read may speak through them (#327 P3). `grantedTasks.service.ts` asks the saved chat, never the browser: unless that chat is the user's own and has read nothing from outside, the task, and every run of a schedule, starts under the untrusted-content rule (`fromUntrustedChat`). What a task reads goes back to the chat that gets its answer (`chatUntrustedContent.ts`).

A task runs once, so its grant ends after 7 days and is not renewed. Work with a schedule has a grant of 30 days that can be renewed; for one later time, until 7 days after it.

| Route | Who | What |
|---|---|---|
| `GET /api/ai/my-grants`, `GET /:id` | the owner | Their grants, without the saved contracts. Another user's is 404. |
| `POST /:id/renew`, `POST /:id/revoke` | the owner | Continue the same grant, or end it at once. |
| `GET /api/ai/grants`, `POST /:id/revoke` (Settings → AI Models → Background work) | ADMIN | Owner, state and counts, never the title, operations or values. |

A run under a grant gets 403 from all of them, and no grant covers them (`isGrantableOperation`). The list is **Left to the assistant** in the chat panel header (`MyGrantsDialog`).

## Writes allowed ahead of time

An operation of a grant is `ask` (every write asks) or `pre_approved` with `preApproval` (`grantPreApproval.ts`):

- `fixed`: the exact values the user confirmed. The server puts them in.
- `free`: the text fields the assistant writes, each with its longest length.

Every required field must be in one of them; a secret field in neither; a free field must be plain text. A call with another value, another field or a longer text is **not** covered: it asks like any other write. So text the run has read cannot change who gets something or how much. Web and HTTP stay closed after untrusted content, as everywhere.

A run may do 10 writes without asking (`runMayWriteUnasked`, counted from the call log, where they are `pre_approved`); the next one asks.

## While the user is away

`backgroundAgentSweep.ts`, hourly on the worker leader:

- An approval of a background run with no answer for 72 hours is denied. The run goes on without that step and the user is told. Runs of a chat have no deadline.
- 7 days before a grant ends its owner is reminded once. A task's grant is not reminded.
