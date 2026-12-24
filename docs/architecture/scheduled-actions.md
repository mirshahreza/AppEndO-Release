# Scheduled actions: reminders and later work of the assistant

Status (issue [#203](https://github.com/mirshahreza/AppEndO-Platform/issues/203), part one, steps 3 and 7): **built**.

## Two kinds

| Kind | What happens at its time | Permission |
|---|---|---|
| `reminder` | A notification with the user's own text. No model, no operation. | None needed |
| `agent` | A background run of the assistant (`agent_task` job) | A grant with subject `scheduled_action` ([delegated-grant.md](./delegated-grant.md)) |

Each starts **once** at a time, **again and again** (5-field cron), or, for `agent`, on an **event**. Level: `owned` ([my-ownership.md](../standards/my-ownership.md)), assumed. The admin scheduler (`/api/scheduler`) is something else: shared, for server functions, and stays for admins.

## Tables

`base_ai_scheduled_actions` (what, when, whose, state) and `base_ai_scheduled_runs` (one row per due time or event), `changes/0033` and `0039`. Deleting a user deletes both. Finished runs are deleted after 90 days.

## How it runs

`scheduledActionRunner.ts`, every 30 seconds on the worker leader:

1. A due action adds one run with slot `at:<time>` and moves to its next time. An event adds one with slot `event:<id>`. (action, slot) is unique, so nothing runs twice, also after a restart.
2. A pending run is claimed. A reminder is sent; other work gets its grant checked and a job, whose task id is the id of the run.
3. The job worker reports back: completed, waiting for an approval, or failed.

| Situation | What happens |
|---|---|
| The server was down at that time | One run for the latest missed time, marked late |
| The run before it is still going | This time is skipped (`still_running`) |
| The user already has 2 background tasks going | The run waits for its turn ([ai-mcp.md](../standards/ai-mcp.md) §Places, turns and time limit of background runs) |
| An admin stopped the assistant | A run that was due waits until the stop is lifted; one that was going on ends (`admin_stopped`), is not tried again, and the user is told ([ai-mcp.md](../standards/ai-mcp.md) §Emergency stop) |
| A run takes longer than its time limit | Ended as failed (`timeout`), not tried again, and the user is told |
| A run fails | Tried again after 5 and then 30 minutes, **unless it already tried a change** (call log): then it stays failed and the user is told |
| The server stopped during a run | Found by the agent run's heartbeat, then the same as a failure |
| Three failed runs in a row | Paused, and the user is told |
| The package it needs is disabled, removed or changed | Paused, and the user is told ([ai-mcp.md](../standards/ai-mcp.md) §When the package changes) |
| The permission expired | Skipped and paused. Renew the grant, then resume. |
| The permission was taken back | Stopped for good |

`agentTaskRecovery.ts` does the same for tasks without a schedule: a job whose server stopped ends as failed and the user is told, instead of holding one of their two places for ever.

One gap is known: if the server stops between sending a reminder and saving that it was sent, it is sent again.

## Time zone

Every action keeps its own time zone, taken from the chat's run context. Due times, the run's "today" and the times on the card use it. The day and month of a cron count in its `calendar`: `jalali` or, without one, Gregorian (`cronCalendar.ts`); `0 9 5 * *` in `jalali` is the 5th of each Persian month, and `L` the last day of the month. A proposal or a reminder whose cron names a day or a month without a calendar is refused, so that nothing runs on a guessed day.

## Events

The source is the user's own notifications: `dispatchNotification` publishes a `UserEvent` (`userEvents.ts`) and only actions **of the recipient** hear it, so no one learns of another's events. The platform's own are in `SCHEDULED_CORE_EVENTS`; packages declare theirs (`capabilities.agent_events`) and publish them for one user without a notification. All of them: `GET /api/ai/my-schedules/events`. The text of an event is untrusted: the run is told it is data, and the untrusted-content rule holds from its start. Events caused by a background run start nothing, and an action starts at most 10 runs an hour from events.

## Limits

20 active or paused per user; a reminder at most every 15 minutes, other work at most every hour; work for one time at most 83 days ahead (the grant ends within 90).

## What the user and the admin see

**Left to the assistant**, a dialog opened from the chat panel header (`MyGrantsDialog`), so it is there in Studio and in every portal. It has the workflow requests waiting for an answer, and two tabs:

- **Work** (`MyWorkList`): reminders and planned work with state, next and last time, why it waits, and the last results; pause, resume, end, delete. Below it the one-time background tasks (`myBackgroundTasks.service.ts`, read from their jobs, no table), which can be stopped.
- **Permissions** (`MyGrantsList`): the grants, to renew or end.

Settings → AI Models → **Background work** (`AiBackgroundWorkModal`, admins): whose permissions exist and in what state, and ending one. Never the title, the operations or the results.

**Notifications.** The words the platform adds (`endo.notice.*`, `endo.work.reason.*`) go through `agentNotice` / `workReasonText` and are in the language of the culture the user last used (`userCulture.service.ts`, user attribute `last_culture`): from the address of their pages (`/ir/...`) and from their chats. Someone with neither gets the application's default culture. A notification for all admins is written for each of them (`textFor`). An error text of a model provider stays as it came. A run or a job that its user stopped tells them nothing.

A new reason code goes into `WORK_REASONS` (`workReason.ts`) with its three texts; a test fails without them.

## Routes

`/api/ai/my-schedules`: list, read with the last 20 runs, `POST /reminders`, `/:id/pause`, `/:id/resume`, `/:id/stop`, `DELETE /:id`; `GET /tasks` and `POST /tasks/:id/stop` for the one-time tasks. The caller's own only, another's is 404, and a run under a grant gets 403. Work of the assistant is made only from the proposal card (`POST /api/ai/my-grants` with `schedule`).

Tests: `scheduledActions.test.ts`, `grantedTasks.test.ts`, `MyGrantsDialog.test.tsx`, `serverText.test.ts`, `agentTaskRecovery.test.ts`.
