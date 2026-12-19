/**
 * Cleans up orphaned non-terminal WorkflowInstance rows (CREATED/RUNNING/SUSPENDED) and their full
 * durable cascade (attempts, waits, Work Items, branch tokens, join arrivals, trace) from a
 * Workflow test/dev database.
 *
 * Why this exists: `src/server/domain/workflow`'s real-DB test suite runs against a shared,
 * non-ephemeral Postgres database (no per-CI-run ephemeral DB exists yet — see
 * `docs/standards/workflow-engine-testing.md` (Slice 12 / test hygiene).
 * `scanAndRecoverExpiredLeases`/`scanAndCompleteDueTimers` (doc06 section 2) are intentionally
 * GLOBAL scans with no per-run filter, so orphaned non-terminal instances left behind by past test
 * runs (or interrupted `npm run dev` sessions) accumulate and get swept into every subsequent
 * scan, occasionally throwing on a long-gone test-only Action key. This script removes that debris
 * safely — SUCCEEDED/FAILED/CANCELLED (terminal) instances are never touched, only genuinely
 * unfinished ones.
 *
 * DANGER: only run this against a Workflow test/dev database. It deletes real in-flight
 * WorkflowInstance rows and everything under them — never run it against a production database
 * with real running workflow instances.
 *
 * Usage:
 * Runs against the control-plane database configured in settings.json.
 *
 *   npm run workflow:cleanup-debris -- --dry-run   # preview only, no deletes
 *   npm run workflow:cleanup-debris                # actually delete
 */
import { closeControlPlaneSequelize } from '../src/server/db/controlPlaneSequelize';
import { Op } from 'sequelize';
import { deleteRows } from '../src/server/db/controlPlaneTableModel';
import { getWorkItemEscalationModel, getWorkItemModel, getWorkItemTransitionModel, getWorkflowBranchTokenModel, getWorkflowExecutionAttemptModel, getWorkflowInstanceModel, getWorkflowJoinArrivalModel, getWorkflowNodeInstanceModel, getWorkflowTraceModel, getWorkflowWaitModel } from '../src/server/domain/workflow/workflowSequelizeModels';

const NON_TERMINAL_STATUSES = ['CREATED', 'RUNNING', 'SUSPENDED'] as const;

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');

  try {
    const nonTerminalIds = (
      await getWorkflowInstanceModel().findAll({
        where: { status: { [Op.in]: [...NON_TERMINAL_STATUSES] } },
        attributes: ['id'],
        raw: true,
      })
    ).map((r) => r.id);

    console.log(`[workflow:cleanup-debris] non-terminal WorkflowInstance rows found: ${nonTerminalIds.length}`);
    if (nonTerminalIds.length === 0) {
      console.log('[workflow:cleanup-debris] nothing to clean up.');
      return;
    }
    if (dryRun) {
      console.log('[workflow:cleanup-debris] --dry-run: no rows deleted. Re-run without --dry-run to actually clean up.');
      return;
    }

    const nodeIds = (await getWorkflowNodeInstanceModel().findAll({
      where: { workflowInstanceId: { [Op.in]: nonTerminalIds } },
      attributes: ['id'],
      raw: true,
    })).map((r) => r.id);

    // Ordered deletes respecting FKs (no ON DELETE CASCADE on these Workflow tables).
    const workItemIds = (
      await getWorkItemModel().findAll({
        where: { nodeInstanceId: { [Op.in]: nodeIds } },
        attributes: ['id'],
        raw: true,
      })
    ).map((r) => r.id);
    await deleteRows(getWorkItemEscalationModel(), { workItemId: { [Op.in]: workItemIds } });
    await deleteRows(getWorkItemTransitionModel(), { workItemId: { [Op.in]: workItemIds } });
    await deleteRows(getWorkflowWaitModel(), { workflowInstanceId: { [Op.in]: nonTerminalIds } });
    await deleteRows(getWorkItemModel(), { nodeInstanceId: { [Op.in]: nodeIds } });
    await deleteRows(getWorkflowExecutionAttemptModel(), { nodeInstanceId: { [Op.in]: nodeIds } });
    await deleteRows(getWorkflowTraceModel(), { workflowInstanceId: { [Op.in]: nonTerminalIds } });
    await deleteRows(getWorkflowJoinArrivalModel(), { workflowInstanceId: { [Op.in]: nonTerminalIds } });
    await deleteRows(getWorkflowNodeInstanceModel(), { workflowInstanceId: { [Op.in]: nonTerminalIds } });
    await deleteRows(getWorkflowBranchTokenModel(), { workflowInstanceId: { [Op.in]: nonTerminalIds } });
    const result = await deleteRows(getWorkflowInstanceModel(), { id: { [Op.in]: nonTerminalIds } });

    console.log(`[workflow:cleanup-debris] deleted ${result.count} WorkflowInstance rows and their full cascade.`);

    const remainingStale = await getWorkflowNodeInstanceModel().count({
      where: { status: 'RUNNING', leaseExpiresAt: { [Op.lte]: new Date() } },
    });
    console.log(`[workflow:cleanup-debris] remaining stale RUNNING nodes with expired lease: ${remainingStale}`);
  } finally {
    await closeControlPlaneSequelize();
  }
}

main().catch((error) => {
  console.error('[workflow:cleanup-debris] failed:', error);
  process.exit(1);
});
