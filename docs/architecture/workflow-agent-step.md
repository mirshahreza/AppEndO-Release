# The agent step of a workflow

Status (issue [#203](https://github.com/mirshahreza/AppEndO-Platform/issues/203), part one, step 4): **built**.

`ai.agent-step` is a core workflow action. The assistant does one step of a workflow with named operations, **in the name of one user, never as the system**, and only after that user allowed it.

## Input and output

| Field | Meaning |
|---|---|
| `title`, `instructions` | The work. The user sees both before they allow it. |
| `operations` | By operation id: `{}`, or the `fixed` and `free` values that let a write run without asking ([delegated-grant.md](./delegated-grant.md)) |
| `data` | What the workflow passes on. Untrusted: the run is told it is data, and the untrusted-content rule holds from its start. |
| `userId` | In whose name. When left out: the person who started the workflow. A workflow no person started must name one. |
| `outcomes` | Optional, 2 to 10 words. The assistant ends with exactly one; the output field `outcome` is there for a branch. |
| `skillId`, `portal`, `timeZone`, `modelId` | Optional |

Output: `text`, `outcome` (when `outcomes` was given), `note` (`no_change`: it was allowed to change something and changed nothing; `some_failed`: one of its changes did not go through), `stepId`. A step whose operations did not do the work fails, whatever its answer says ([ai-mcp.md](../standards/ai-mcp.md) §Done means done). The run always has the audience of a product, so it never has Studio's tools.

## Permission

A grant with subject `workflow_step`, level `owned` ([my-ownership.md](../standards/my-ownership.md), assumed). Its subject is a hash of the workflow, the node as it was published, and the evaluated operations with their fixed values. So:

- A later run of the same step does not ask again while the grant lasts (30 days, renewable).
- A step that was changed and published again asks again, and so does one with other operations or fixed values.
- One answer counts for every run that waits for the same step.

The instructions the user saw may contain values of the run; they can differ in a later run. What the step may **do** cannot.

The user is notified and answers in **Left to the assistant** in the chat. Nobody else can answer: not an admin, not the assistant. No answer within 72 hours is a no.

## How it runs

Table `base_ai_workflow_steps` (`changes/0034`), one row per invocation of the action. Service: `workflowAgentSteps.service.ts`.

1. The engine calls the action. The step is saved and the action answers `WAITING`: the node becomes `WAITING` without a lease, and its attempt stays open.
2. With a grant, the 30-second tick on the worker leader gives the step to the job queue (`agent_task`, at most two per user; otherwise it waits its turn).
3. The job worker reports back. A change that needs approval waits for the user as in any background run.
4. When the step ends, the node is woken (`WAITING` to `READY`) and the engine calls the action again with the same invocation id. Now it answers with the result. A wake that was lost is repeated by the tick.

| Situation | What the workflow sees |
|---|---|
| Not allowed, not answered, the permission ended, or a package it needs is gone or changed | `AI_AGENT_STEP_NOT_ALLOWED` (class `PERMISSION`) |
| The run failed and changed nothing | `AI_AGENT_STEP_FAILED` (class `EXTERNAL_ERROR`); the retry policy of the node may start it again |
| The run failed after it tried a change | `AI_AGENT_STEP_PARTLY_DONE`; never started again |
| The user stopped the run | `AI_AGENT_STEP_STOPPED`; never started again |
| The input is wrong, or an operation is not open to this user | `AI_AGENT_STEP_INVALID`, before anything is asked |
| The workflow was cancelled | The step ends and its run is stopped |
| A server stopped during a dispatch | The node goes back to `READY`; the step is found by its invocation id |

An `ON_ERROR` edge catches these like any other failure. Ended steps are deleted after 90 days.

## Limits

- Not inside `FOR_EACH`, `LOOP` or a compensation. A simulation needs a fixture for it.
- Up to 30 seconds between a permission and the start of the work.
- If a server stops at the moment a run is handed to the queue, the step fails as partly done, because the job may exist.

## Engine contract

Only an action with `executionMode: 'AGENTIC'` may answer `WAITING` (`ActionExecutorContext.canWait`). It must keep its own record by `logicalInvocationId`, because it is called again whenever the engine is not sure.

Tests: `workflowAgentSteps.test.ts`, `engine/__tests__/agentStepWait.test.ts` (real database), `MyGrantsDialog.test.tsx`.
