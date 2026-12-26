import type { ControlPlaneDbProvider } from './controlPlaneDatabase';
import { addMissingColumns } from './controlPlaneOwnedTables';

/**
 * #326 — the assignee columns of `base_work_items` and the schedule and list columns of `base_jobs`, on a database
 * created before them. All but the list column are filled from the JSON they repeat. On SQL Server `changes/0041` to
 * `changes/0044` do this.
 */
export const ensureScheduleAndAssigneeColumns = async (provider: ControlPlaneDbProvider): Promise<void> => {
  if (provider === 'sqlserver') return;
  // The repositories load most of the domain layer, which itself imports `db/`.
  const [{ getJobModel }, { getWorkflowWaitModel, getWorkItemModel }, { fillJobScheduleColumns }, { fillWorkItemAssignees }] = await Promise.all([
    import('../domain/jobs/jobSequelizeModel'),
    import('../domain/workflow/workflowSequelizeModels'),
    import('../domain/jobs/jobRepository'),
    import('../domain/workflow/workItemRepository'),
  ]);
  await addMissingColumns(getWorkItemModel, ['resolved_user_id', 'resolved_role_id']);
  await addMissingColumns(getJobModel, ['scheduled_task_id', 'cron_slot', 'list_payload_json']);
  // These columns are older; naming them adds the indexes that use them.
  await addMissingColumns(getJobModel, ['started_at']);
  await addMissingColumns(getWorkflowWaitModel, ['child_instance_id']);
  await fillWorkItemAssignees();
  await fillJobScheduleColumns();
};
