# Jobs and scheduler (user guide)

AppEndO provides **scheduled tasks** (cron-like) and a **jobs** runtime that executes background work: retries, logs, cancel, and visibility in studio grids.

Use this for recurring maintenance, integrations, report generation, and workflow-adjacent batch steps—not as a substitute for the full **workflow engine** when human tasks are required.

## Concepts

| Term | Meaning |
| --- | --- |
| **Scheduled task** | Definition: schedule expression, handler/function reference, enabled flag |
| **Job run** | Single execution instance with status, timestamps, logs |
| **Missed run** | Policy behavior when node was down (inspect scheduler settings) |

## Administrator tasks

### Scheduled tasks

- **Create** task with schedule and target ([create-scheduled-task](../how-to/scheduled-tasks/create-scheduled-task.md))
- **Edit** or **enable/disable** ([edit-scheduled-task](../how-to/scheduled-tasks/edit-scheduled-task.md), [enable-disable-scheduled-task](../how-to/scheduled-tasks/enable-disable-scheduled-task.md))
- **Delete** obsolete tasks ([delete-scheduled-task](../how-to/scheduled-tasks/delete-scheduled-task.md))

### Job runs

- **View** jobs list and filter ([view-jobs-list](../how-to/scheduled-tasks/view-jobs-list.md), [filter-jobs-grid](../how-to/scheduled-tasks/filter-jobs-grid.md))
- **Retry** failed job when safe ([retry-failed-job](../how-to/scheduled-tasks/retry-failed-job.md))
- **Cancel** running job ([cancel-running-job](../how-to/scheduled-tasks/cancel-running-job.md))

Dedicated **jobs** HowTos may exist under [how-to/jobs/](../how-to/README.md) for operations-specific grids.

## Observability

Correlate job failures with **application logs** and Server Function logs. For AI-triggered jobs, inspect agent traces ([view-ai-trace-or-tool-calls](../how-to/ai-assistant/view-ai-trace-or-tool-calls.md)).

## Multi-node

Run scheduler on designated **worker** roles per [multi-node-deployment](../architecture/multi-node-deployment.md); avoid duplicate cron on every node unless documented for your topology.

## Related

- [server-functions-user.md](./server-functions-user.md) — handlers invoked by jobs
- [settings-and-security-user.md](./settings-and-security-user.md) — logging levels
- HowTos: [how-to/scheduled-tasks/](../how-to/README.md)